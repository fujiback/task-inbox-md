import { editorInfoField, editorLivePreviewField } from 'obsidian';
import { Prec, StateEffect, StateField } from '@codemirror/state';
import type { EditorState, Extension, Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, showPanel } from '@codemirror/view';
import type { DecorationSet, ViewUpdate } from '@codemirror/view';
import { archiveCandidates, dateDisplay, nextStatus, parseTasks } from './core/tasks.ts';
import { enterCandidate, mapCandidate } from './core/auto-assign.ts';
import type { EnterCandidate } from './core/auto-assign.ts';
import type { Task, Metadata } from './core/tasks.ts';
import type TaskInboxPlugin from './main.ts';
import type { TaskDocument } from './core/service.ts';
import { validColor } from './settings.ts';

export const refreshEffect = StateEffect.define<null>();
type Parsed = { path: string; tasks: Task[]; candidates: number; skipped: string[]; active: boolean; prefixes: string };

export function createTaskExtension(plugin: TaskInboxPlugin): Extension {
  const pending = new WeakMap<EditorView, Set<{ candidate: EnterCandidate | null }>>();
  const tracking = EditorView.updateListener.of(update => {
    if (!update.docChanged) return;
    for (const item of pending.get(update.view) ?? []) {
      if (item.candidate) item.candidate = mapCandidate(item.candidate, update.changes);
    }
  });
  const enter = EditorView.domEventObservers({
    keydown(event, view) {
      if (event.key !== 'Enter' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
        || event.isComposing || event.keyCode === 229 || view.compositionStarted) return;
      const info = view.state.field(editorInfoField, false), selection = view.state.selection;
      const path = info?.file?.path;
      if (!plugin.managed(path) || !info?.editor || selection.ranges.length !== 1 || !selection.main.empty) return;
      const before = view.state.doc;
      const candidate = enterCandidate(before.toString(), selection.main.head, plugin.settings.knownPrefixes);
      if (!candidate || !path) return;
      setTimeout(() => {
        const currentInfo = view.state.field(editorInfoField, false);
        if (!plugin.views.has(view) || !plugin.managed(path) || currentInfo?.file?.path !== path || currentInfo.editor !== info.editor) return;
        const after = view.state.doc;
        if (after.lines !== before.lines + 1 || after.length <= candidate.to
          || after.sliceString(0, candidate.to) !== before.sliceString(0, candidate.to)
          || after.sliceString(candidate.to, candidate.to + 1) !== '\n') return;
        const item = { candidate: candidate as EnterCandidate | null };
        const items = pending.get(view) ?? new Set<typeof item>();
        items.add(item); pending.set(view, items);
        plugin.run(async () => {
          try { await plugin.assignAfterEnter(view, path, () => item.candidate); }
          finally { items.delete(item); }
        });
      }, 0);
    },
  });
  const scope = (state: EditorState) => {
    const path = state.field(editorInfoField, false)?.file?.path ?? '';
    return { path, active: Boolean(state.field(editorLivePreviewField, false) && plugin.managed(path) && plugin.settings.enabled) };
  };
  const parse = (state: EditorState): Parsed => {
    const { path, active } = scope(state);
    const prefixes = JSON.stringify(plugin.settings.knownPrefixes);
    if (!active) return { path, active, tasks: [], candidates: 0, skipped: [], prefixes };
    const text = state.doc.toString();
    plugin.count(path, 'taskParse');
    const tasks = parseTasks(text, plugin.settings.knownPrefixes), plan = archiveCandidates(text, tasks);
    return { path, active, tasks, candidates: plan.candidates.length, skipped: plan.skipped, prefixes };
  };
  const parsed = StateField.define<Parsed>({
    create: parse,
    update(value, transaction) {
      const next = scope(transaction.state);
      if (next.path !== value.path || next.active !== value.active || (next.active && (transaction.docChanged || value.prefixes !== JSON.stringify(plugin.settings.knownPrefixes)))) return parse(transaction.state);
      return transaction.effects.some(e => e.is(refreshEffect)) ? { ...value } : value;
    },
  });
  const source = (view: EditorView): TaskDocument => {
    const info = view.state.field(editorInfoField);
    if (!info.editor) throw new Error('エディタが見つかりません');
    return plugin.document(info.editor, info);
  };
  class Checkbox extends WidgetType {
    task: Task; path: string;
    constructor(task: Task, path: string) { super(); this.task = task; this.path = path; }
    eq(other: Checkbox) { return this.task.id === other.task.id && this.task.status === other.task.status && this.path === other.path; }
    toDOM(view: EditorView) {
      plugin.count(this.path, 'widgetCreate');
      const button = document.createElement('button');
      button.className = `taskinbox-checkbox taskinbox-${this.task.status?.toLowerCase()}`;
      button.dataset.taskId = this.task.id;
      button.setAttribute('role', 'checkbox');
      button.setAttribute('aria-checked', this.task.status === 'WIP' ? 'mixed' : String(this.task.status === 'DONE'));
      button.setAttribute('aria-label', `${this.task.id}: ${this.task.status} → ${nextStatus(this.task.status!)}`);
      button.title = button.getAttribute('aria-label')!;
      button.addEventListener('mousedown', e => e.stopPropagation());
      button.addEventListener('click', e => {
        e.preventDefault(); e.stopPropagation();
        plugin.act(source(view), this.task.id, 'cycle');
      });
      return button;
    }
    ignoreEvent() { return true; }
  }
  class Info extends WidgetType {
    task: Task; path: string; metadata: Metadata; diagnostics: string[]; signature: string;
    constructor(task: Task, path: string) {
      super(); this.task = task; this.path = path;
      const resolved = plugin.metadata(task);
      this.metadata = resolved.metadata; this.diagnostics = resolved.diagnostics;
      this.signature = JSON.stringify([task.id, task.status, resolved, plugin.settings, dateDisplay(this.metadata, task.status!, new Date(), plugin.settings.showCompletedMetadata)]);
    }
    eq(other: Info) { return this.path === other.path && this.signature === other.signature; }
    toDOM(view: EditorView) {
      plugin.count(this.path, 'widgetCreate');
      const span = document.createElement('span'); span.className = 'taskinbox-info';
      span.contentEditable = 'false';
      const flag = document.createElement('button'); flag.type = 'button';
      flag.className = `taskinbox-flag${this.metadata.flagged ? ' is-flagged' : ''}`;
      flag.textContent = this.metadata.flagged ? '⚑' : '⚐';
      flag.setAttribute('aria-label', `${this.task.id}: フラグを${this.metadata.flagged ? '解除' : '設定'}`);
      flag.setAttribute('aria-pressed', String(Boolean(this.metadata.flagged)));
      flag.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); plugin.act(source(view), this.task.id, 'flag'); });
      span.append(flag);
      for (const id of this.metadata.labels ?? []) {
        const definition = plugin.settings.labels[id];
        const label = document.createElement('span'); label.className = 'taskinbox-label'; label.textContent = definition?.name ?? id; label.title = id;
        if (definition && validColor(definition.color)) label.style.setProperty('--taskinbox-label-color', definition.color);
        span.append(label);
      }
      const display = dateDisplay(this.metadata, this.task.status!, new Date(), plugin.settings.showCompletedMetadata);
      if (plugin.settings.showElapsed && display.elapsed) { const age = document.createElement('span'); age.textContent = display.elapsed; span.append(age); }
      if (plugin.settings.showDue && display.due) {
        const due = document.createElement('button'); due.type = 'button';
        due.className = `taskinbox-due taskinbox-${display.due.tone}`; due.textContent = `▦ ${display.due.text}`;
        due.title = display.due.absolute; due.setAttribute('aria-label', `${this.task.id}: 期限 ${display.due.absolute}`);
        due.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); plugin.act(source(view), this.task.id, 'due'); });
        span.append(due);
      }
      if (this.diagnostics.length) {
        const warning = document.createElement('span'); warning.className = 'taskinbox-diagnostic'; warning.textContent = '⚠';
        warning.title = this.diagnostics.join('\n'); warning.setAttribute('aria-label', this.diagnostics.join('。')); span.append(warning);
      }
      return span;
    }
    ignoreEvent() { return true; }
  }
  const decorations = (view: EditorView): DecorationSet => {
    const model = view.state.field(parsed);
    if (!model.active) return Decoration.none;
    const ranges: Range<Decoration>[] = [];
    for (const task of model.tasks) {
      if (!view.visibleRanges.some(r => r.from <= task.to && r.to >= task.from)) continue;
      if (!task.status) continue;
      const selectedLine = view.state.selection.ranges.some(r => r.from <= task.to && r.to >= task.from);
      const selectedMarker = view.state.selection.ranges.some(r => r.from <= task.markerFrom + 2 && r.to >= task.markerFrom - 1);
      ranges.push(Decoration.line({ class: `taskinbox-line taskinbox-status-${task.status.toLowerCase()}` }).range(task.from));
      ranges.push(Decoration.mark({ class: 'taskinbox-id', attributes: { 'data-taskinbox-id': task.id, title: 'Ctrl/Cmd + クリックで詳細を開く' } }).range(task.idFrom, task.idFrom + task.id.length));
      // Include the list prefix so this range encloses Obsidian's native checkbox replacement.
      // The ID/title stay as document text; selecting the marker exposes the original prefix.
      if (!selectedMarker && !view.composing) ranges.push(Decoration.replace({ widget: new Checkbox(task, model.path) }).range(task.from + task.raw.search(/\S/), task.idFrom));
      if (plugin.settings.hideInlineMetadata && !selectedLine && !view.composing) {
        for (const field of task.fields) ranges.push(Decoration.replace({}).range(field.from, field.to));
      }
      ranges.push(Decoration.widget({ widget: new Info(task, model.path), side: 1 }).range(task.to));
    }
    return Decoration.set(ranges, true);
  };
  const viewPlugin = ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    view: EditorView;
    constructor(view: EditorView) { this.view = view; plugin.views.add(view); this.decorations = decorations(view); }
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.viewportChanged || update.startState.field(parsed) !== update.state.field(parsed)
        || update.transactions.some(t => t.effects.some(e => e.is(refreshEffect)))) this.decorations = decorations(update.view);
    }
    destroy() { plugin.views.delete(this.view); }
  }, { decorations: value => value.decorations });
  const panel = (view: EditorView) => {
    plugin.count(view.state.field(parsed).path, 'panelCreate');
    const dom = document.createElement('div'); dom.className = 'taskinbox-panel';
    const counts = document.createElement('span'); counts.setAttribute('aria-live', 'polite');
    const button = document.createElement('button'); button.type = 'button'; button.className = 'taskinbox-archive';
    const click = () => plugin.run(async () => { const result = await plugin.service.archive(source(view)); plugin.reportArchive(result); });
    const settings = document.createElement('button'); settings.type = 'button';
    settings.textContent = '設定'; settings.setAttribute('aria-label', 'TaskInbox.mdの設定を開く');
    const openSettings = () => plugin.openSettings();
    settings.addEventListener('click', openSettings);
    button.addEventListener('click', click); dom.append(counts, button, settings);
    const update = () => {
      const model = view.state.field(parsed);
      counts.textContent = (['TODO', 'WIP', 'DONE'] as const).map(s => `${s} ${model.tasks.filter(t => t.status === s).length}`).join(' · ');
      button.textContent = plugin.service.busy ? 'Archiving…' : `Archive Completed (${model.candidates})`;
      button.disabled = !model.candidates || plugin.service.busy || Boolean(plugin.configurationError());
      button.title = model.skipped.join('\n') || '完了タスクをDoneへ移動';
    };
    update(); return { dom, top: true, update, destroy: () => { button.removeEventListener('click', click); settings.removeEventListener('click', openSettings); } };
  };
  const events = EditorView.domEventHandlers({
    mousedown(event, view) {
      if (!(event.ctrlKey || event.metaKey)) return false;
      const target = (event.target as HTMLElement).closest<HTMLElement>('[data-taskinbox-id]');
      if (!target || !view.state.field(parsed).active) return false;
      event.preventDefault(); plugin.act(source(view), target.dataset.taskinboxId!, 'open'); return true;
    },
    contextmenu(event, view) {
      const model = view.state.field(parsed); if (!model.active) return false;
      const position = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (position === null) return false;
      const task = model.tasks.find(t => position >= t.from && position <= t.to);
      const info = view.state.field(editorInfoField);
      plugin.contextTarget = task && info.editor ? { editor: info.editor, path: model.path, id: task.id, time: Date.now() } : undefined;
      return false;
    },
    compositionend(_event, view) { setTimeout(() => { if (plugin.views.has(view)) view.dispatch({ effects: refreshEffect.of(null) }); }, 0); return false; },
  });
  return [parsed, tracking, Prec.highest(enter), Prec.highest(viewPlugin), Prec.highest(events), showPanel.compute([parsed], state => state.field(parsed).active ? panel : null)];
}
