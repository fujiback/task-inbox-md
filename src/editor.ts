import { editorInfoField, editorLivePreviewField } from 'obsidian';
import { Annotation, EditorSelection, Prec, StateEffect, StateField, Transaction } from '@codemirror/state';
import { defaultKeymap, history, historyKeymap, isolateHistory } from '@codemirror/commands';
import type { EditorState, Extension, Range } from '@codemirror/state';
import { Decoration, EditorView, ViewPlugin, WidgetType, keymap, placeholder, showPanel } from '@codemirror/view';
import type { DecorationSet, ViewUpdate } from '@codemirror/view';
import { archiveCandidates, dateDisplay, nextStatus, parseTasks } from './core/tasks.ts';
import { enterCandidate, mapCandidate, confirmedEnter } from './core/auto-assign.ts';
import type { EnterCandidate } from './core/auto-assign.ts';
import type { Task, Metadata } from './core/tasks.ts';
import type TaskInboxPlugin from './main.ts';
import type { TaskDocument } from './core/service.ts';
import { validColor } from './settings.ts';
import { exposeSelection, isVisualEdge, leavesDetail } from './core/inline-navigation.ts';
import { showDetail } from './core/detail-visibility.ts';
import { textChange } from './core/text-change.ts';
import type { InlineDetailDraft } from './inline-detail.ts';

export const refreshEffect = StateEffect.define<null>();
type Parsed = { path: string; inbox: boolean; tasks: Task[]; candidates: number; skipped: string[]; active: boolean; prefixes: string };
type InlineDetail = { path: string; draft: InlineDetailDraft };

export function createTaskExtension(plugin: TaskInboxPlugin, inline?: InlineDetail): Extension {
  const views = inline ? plugin.inlineViews : plugin.views;
  const scope = (state: EditorState) => {
    const path = inline?.path ?? state.field(editorInfoField, false)?.file?.path ?? '';
    const kind = inline ? 'detail' : plugin.taskScope(path);
    const live = Boolean(inline || state.field(editorLivePreviewField, false));
    return { path, kind, inbox: kind === 'inbox', active: Boolean(kind && live && plugin.settings.enabled) };
  };
  const source = (view: EditorView): TaskDocument => {
    if (inline) {
      const check = () => { if (!views.has(view)) throw new Error('詳細エディタが閉じられました'); };
      return { path: inline.path, inlineOnly: true, read: () => { check(); return view.state.doc.toString(); }, change: changes => {
        check();
        view.dispatch({ changes: changes.map(c => ({ from: c.from, to: c.to, insert: c.text })),
          annotations: [Transaction.userEvent.of('input.taskinbox'), isolateHistory.of('full')] });
      } };
    }
    const info = view.state.field(editorInfoField);
    if (!info.editor) throw new Error('エディタが見つかりません');
    return plugin.document(info.editor, info);
  };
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
      const { path, kind } = scope(view.state);
      if (!kind || (!inline && !info?.editor) || selection.ranges.length !== 1 || !selection.main.empty) return;
      const available = () => views.has(view) && scope(view.state).kind === kind && scope(view.state).path === path
        && (inline || view.state.field(editorInfoField, false)?.editor === info?.editor);
      const before = view.state.doc;
      const candidate = enterCandidate(before.toString(), selection.main.head, plugin.settings.knownPrefixes);
      if (!candidate || !path) return;
      setTimeout(() => {
        if (!available()) return;
        const after = view.state.doc;
        if (!confirmedEnter(before, after, candidate)) return;
        const item = { candidate: candidate as EnterCandidate | null };
        const items = pending.get(view) ?? new Set<typeof item>();
        items.add(item); pending.set(view, items);
        plugin.run(async () => {
          try { await plugin.assignAfterEnter(source(view), () => available() ? item.candidate : null); }
          finally { items.delete(item); }
        });
      }, 0);
    },
  });
  const parse = (state: EditorState): Parsed => {
    const { path, active, inbox } = scope(state);
    const prefixes = JSON.stringify(plugin.settings.knownPrefixes);
    if (!active) return { path, active, inbox, tasks: [], candidates: 0, skipped: [], prefixes };
    const text = state.doc.toString();
    plugin.count(path, 'taskParse');
    const tasks = parseTasks(text, plugin.settings.knownPrefixes);
    const plan = inbox ? archiveCandidates(text, tasks) : { candidates: [], skipped: [] };
    return { path, active, inbox, tasks, candidates: plan.candidates.length, skipped: plan.skipped, prefixes };
  };
  const parsed = StateField.define<Parsed>({
    create: parse,
    update(value, transaction) {
      const next = scope(transaction.state);
      if (next.path !== value.path || next.active !== value.active || next.inbox !== value.inbox || (next.active && (transaction.docChanged || value.prefixes !== JSON.stringify(plugin.settings.knownPrefixes)))) return parse(transaction.state);
      return transaction.effects.some(e => e.is(refreshEffect)) ? { ...value } : value;
    },
  });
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
    constructor(task: Task, path: string, inlineOnly: boolean) {
      super(); this.task = task; this.path = path;
      const resolved = plugin.metadata(task, inlineOnly);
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
      const selectedLine = exposeSelection(view.hasFocus, view.state.selection.ranges.some(r => r.from <= task.to && r.to >= task.from));
      const selectedMarker = exposeSelection(view.hasFocus, view.state.selection.ranges.some(r => r.from <= task.markerFrom + 2 && r.to >= task.markerFrom - 1));
      ranges.push(Decoration.line({ class: `taskinbox-line taskinbox-status-${task.status.toLowerCase()}` }).range(task.from));
      const attributes: Record<string, string> = { 'data-taskinbox-id': task.id };
      if (model.inbox) attributes.title = 'Shift+Enterで詳細を編集 / Ctrl/Cmd + クリックで別タブに開く';
      ranges.push(Decoration.mark({ class: 'taskinbox-id', attributes }).range(task.idFrom, task.idFrom + task.id.length));
      if (model.inbox) {
        let from = task.idFrom + task.id.length;
        for (const field of task.fields) {
          if (from < field.from) ranges.push(Decoration.mark({ class: 'taskinbox-title' }).range(from, field.from));
          from = field.to;
        }
        if (from < task.to) ranges.push(Decoration.mark({ class: 'taskinbox-title' }).range(from, task.to));
      }
      // Include the list prefix so this range encloses Obsidian's native checkbox replacement.
      // The ID/title stay as document text; selecting the marker exposes the original prefix.
      if (!selectedMarker && (!selectedLine || !view.composing)) ranges.push(Decoration.replace({ widget: new Checkbox(task, model.path) }).range(task.from + task.raw.search(/\S/), task.idFrom));
      if (plugin.settings.hideInlineMetadata && !selectedLine) {
        for (const field of task.fields) ranges.push(Decoration.replace({}).range(field.from, field.to));
      }
      ranges.push(Decoration.widget({ widget: new Info(task, model.path, !model.inbox), side: 1 }).range(task.to));
    }
    return Decoration.set(ranges, true);
  };
  const viewPlugin = ViewPlugin.fromClass(class {
    decorations: DecorationSet;
    view: EditorView;
    constructor(view: EditorView) { this.view = view; views.add(view); this.decorations = decorations(view); }
    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.viewportChanged || update.focusChanged || update.startState.field(parsed) !== update.state.field(parsed)
        || update.transactions.some(t => t.effects.some(e => e.is(refreshEffect)))) this.decorations = decorations(update.view);
    }
    destroy() { views.delete(this.view); if (!inline) plugin.forgetDrafts(this.view); }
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
      const model = view.state.field(parsed);
      if (!target || !model.active || !model.inbox) return false;
      event.preventDefault(); plugin.act(source(view), target.dataset.taskinboxId!, 'open'); return true;
    },
    contextmenu(event, view) {
      const model = view.state.field(parsed); if (!model.active || inline) return false;
      const position = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (position === null) return false;
      const task = model.tasks.find(t => position >= t.from && position <= t.to);
      const info = view.state.field(editorInfoField);
      plugin.contextTarget = task && info.editor ? { editor: info.editor, path: model.path, id: task.id, time: Date.now() } : undefined;
      return false;
    },
    compositionend(_event, view) {
      if (scope(view.state).kind) setTimeout(() => { if (views.has(view) && scope(view.state).kind) view.dispatch({ effects: refreshEffect.of(null) }); }, 0);
      return false;
    },
  });
  const extensions = [parsed, tracking, Prec.highest(enter), Prec.highest(viewPlugin), Prec.highest(events)];
  if (inline) return extensions;

  type OpenDetail = InlineDetail & { id: string; inboxPath: string };
  const openRequests = new WeakMap<EditorView, object>();
  const unmountDetailEditor = new WeakMap<HTMLElement, () => void>();
  type DetailState = { opened: Map<string, OpenDetail>; closed: Set<string>; path: string };
  const setDetails = StateEffect.define<DetailState>();
  const visualEdge = (view: EditorView, forward: boolean) => {
    const selection = view.state.selection.main;
    const line = view.state.doc.lineAt(selection.head);
    const boundary = view.moveToLineBoundary(selection, forward, true).head;
    const edge = view.moveToLineBoundary(EditorSelection.cursor(forward ? line.to : line.from), forward, true).head;
    return isVisualEdge(line.number === (forward ? view.state.doc.lines : 1), boundary, edge);
  };
  const transfer = (from: EditorView, to: EditorView, lineNumber: number, lastVisualLine: boolean) => {
    const source = from.coordsAtPos(from.state.selection.main.head);
    const line = to.state.doc.line(lineNumber);
    const target = to.coordsAtPos(lastVisualLine ? line.to : line.from, lastVisualLine ? -1 : 1);
    let position = lastVisualLine ? line.to : line.from;
    if (source && target) {
      const candidate = to.posAtCoords({ x: source.left, y: (target.top + target.bottom) / 2 }, false);
      if (candidate !== null) position = Math.max(line.from, Math.min(line.to, candidate));
    }
    to.dispatch({ selection: { anchor: position }, scrollIntoView: true });
    to.focus();
  };
  const openDetails = StateField.define<DetailState>({
    create: () => ({ opened: new Map(), closed: new Set(), path: '' }),
    update(value, transaction) {
      for (const effect of transaction.effects) if (effect.is(setDetails)) return effect.value;
      return value.path === scope(transaction.state).path ? value : { opened: new Map(), closed: new Set(), path: scope(transaction.state).path };
    },
  });
  class DetailEditor extends WidgetType {
    constructor(readonly detail: OpenDetail) { super(); }
    eq(other: DetailEditor) { return this.detail === other.detail; }
    toDOM(parent: EditorView) {
      const doc = parent.dom.ownerDocument;
      const dom = doc.createElement('div'); dom.className = 'taskinbox-detail'; dom.dataset.detailId = this.detail.id;
      const close = doc.createElement('button'); close.type = 'button'; close.className = 'taskinbox-detail-close';
      close.textContent = '×'; close.setAttribute('aria-label', `${this.detail.id}: 詳細を閉じる`);
      const leave = () => {
        openRequests.delete(parent); parent.focus();
        const state = parent.state.field(openDetails), opened = new Map(state.opened), closed = new Set(state.closed);
        opened.delete(this.detail.id); closed.add(this.detail.id);
        parent.dispatch({ effects: setDetails.of({ ...state, opened, closed }) });
      };
      close.addEventListener('click', leave);
      const status = doc.createElement('div'); status.className = 'taskinbox-error'; status.setAttribute('role', 'status');
      const { draft, id } = this.detail;
      const incoming = Annotation.define<boolean>();
      const crossing = EditorView.domEventHandlers({
        keydown(event, child) {
          if (event.key === 'Backspace' && !child.state.doc.length && !event.shiftKey && !event.altKey
            && !event.ctrlKey && !event.metaKey && !event.isComposing && event.keyCode !== 229 && !child.compositionStarted) {
            event.preventDefault();
            leave();
            return true;
          }
          if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return false;
          const down = event.key === 'ArrowDown', selection = child.state.selection;
          if (!leavesDetail(selection.ranges.length, selection.main.empty, visualEdge(child, down),
            event.shiftKey || event.altKey || event.ctrlKey || event.metaKey,
            event.isComposing || event.keyCode === 229 || child.compositionStarted)) return false;
          const matches = parent.state.field(parsed).tasks.filter(task => task.id === id && task.status);
          if (matches.length !== 1) return false;
          const line = parent.state.doc.lineAt(matches[0].to);
          const next = down && line.number < parent.state.doc.lines ? line.number + 1 : line.number;
          event.preventDefault();
          transfer(child, parent, next, !down);
          return true;
        },
      });
      const child = new EditorView({ doc: draft.body, parent: dom, extensions: [
        EditorView.lineWrapping, history(), Prec.highest(crossing), keymap.of([...defaultKeymap, ...historyKeymap]),
        placeholder('メモを入力'), EditorView.contentAttributes.of({ 'aria-label': `${id}: タスクの詳細` }),
        createTaskExtension(plugin, this.detail),
        EditorView.updateListener.of(update => {
          if (update.docChanged && !update.transactions.some(transaction => transaction.annotation(incoming))) draft.edit(update.state.doc.toString());
        }),
      ] });
      draft.canAcceptExternal = () => !child.compositionStarted;
      const updateStatus = () => {
        status.textContent = draft.error; status.hidden = !draft.error;
        const current = child.state.doc.toString();
        if (current !== draft.body && !child.compositionStarted) {
          child.dispatch({ changes: textChange(current, draft.body), annotations: [incoming.of(true), Transaction.addToHistory.of(false)] });
        }
      };
      draft.changed = updateStatus;
      updateStatus();
      const compositionEnd = () => setTimeout(() => draft.resume(), 0);
      child.contentDOM.addEventListener('compositionend', compositionEnd);
      unmountDetailEditor.set(dom, () => {
        child.contentDOM.removeEventListener('compositionend', compositionEnd);
        draft.canAcceptExternal = () => true;
        if (draft.changed === updateStatus) draft.changed = undefined;
        child.destroy();
      });
      dom.append(close, status);
      dom.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !event.isComposing && !child.compositionStarted) { event.preventDefault(); parent.focus(); }
        event.stopPropagation();
      });
      return dom;
    }
    destroy(dom: HTMLElement) { unmountDetailEditor.get(dom)?.(); }
  }
  const detailDecoration = EditorView.decorations.compute([parsed, openDetails], state => {
    const model = state.field(parsed), details = state.field(openDetails);
    if (!model.active || !model.inbox) return Decoration.none;
    const ranges: Range<Decoration>[] = [];
    const counts = new Map<string, number>();
    for (const task of model.tasks) counts.set(task.id, (counts.get(task.id) ?? 0) + 1);
    for (const task of model.tasks) {
      const detail = details.opened.get(task.id);
      if (detail && task.status && counts.get(task.id) === 1)
        ranges.push(Decoration.widget({ widget: new DetailEditor(detail), block: true, side: 1 }).range(task.to));
    }
    return Decoration.set(ranges, true);
  });
  const reconcile = ViewPlugin.fromClass(class {
    scheduled = false;
    constructor(readonly view: EditorView) { if (scope(view.state).inbox) this.schedule(); }
    update(update: ViewUpdate) {
      if (scope(update.state).inbox && (update.docChanged || update.startState.field(parsed) !== update.state.field(parsed)
        || update.transactions.some(t => t.effects.some(e => e.is(refreshEffect))))) this.schedule();
    }
    schedule() {
      if (this.scheduled) return;
      this.scheduled = true;
      queueMicrotask(() => {
        this.scheduled = false;
        if (!views.has(this.view)) return;
        const model = this.view.state.field(parsed), state = this.view.state.field(openDetails);
        if (!model.active || !model.inbox) return;
        const opened = new Map<string, OpenDetail>();
        const counts = new Map<string, number>();
        for (const task of model.tasks) counts.set(task.id, (counts.get(task.id) ?? 0) + 1);
        for (const task of model.tasks) {
          if (!task.status) continue;
          const previous = state.opened.get(task.id);
          const resolved = plugin.existingInlineDetail(this.view, task.id);
          if (!showDetail(Boolean(resolved), state.closed.has(task.id), counts.get(task.id) === 1,
            Boolean(previous?.draft.dirty), Boolean(resolved?.draft.body.length), Boolean(previous))) continue;
          if (resolved) opened.set(task.id, previous?.path === resolved.path && previous.draft === resolved.draft
            ? previous : { ...resolved, id: task.id, inboxPath: model.path });
          else if (previous?.draft.dirty) opened.set(task.id, previous);
        }
        if (opened.size !== state.opened.size || [...opened].some(([id, detail]) => state.opened.get(id) !== detail))
          this.view.dispatch({ effects: setDetails.of({ ...state, path: model.path, opened }) });
      });
    }
  });
  const detailKey = EditorView.domEventHandlers({
    keydown(event, view) {
      if (!scope(view.state).inbox) return false;
      if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && view.hasFocus
        && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey
        && !event.isComposing && event.keyCode !== 229 && !view.compositionStarted) {
        const selection = view.state.selection, model = view.state.field(parsed);
        if (model.active && model.inbox && selection.ranges.length === 1 && selection.main.empty) {
          const line = view.state.doc.lineAt(selection.main.head), down = event.key === 'ArrowDown';
          const boundary = view.moveToLineBoundary(selection.main, down, true).head;
          const edge = view.moveToLineBoundary(EditorSelection.cursor(down ? line.to : line.from), down, true).head;
          const atBoundary = boundary === edge || selection.main.head === (down ? line.to : line.from);
          const task = atBoundary ? model.tasks.find(t => {
            const taskLine = view.state.doc.lineAt(t.from);
            return down ? taskLine.number === line.number : taskLine.number + 1 === line.number;
          }) : undefined;
          const detail = task && view.state.field(openDetails).opened.get(task.id);
          const dom = detail && Array.from(view.contentDOM.querySelectorAll<HTMLElement>('.taskinbox-detail')).find(el => el.dataset.detailId === detail.id);
          const child = dom && [...plugin.inlineViews].find(item => dom.contains(item.dom));
          if (child) {
            event.preventDefault();
            transfer(view, child, down ? 1 : child.state.doc.lines, !down);
            return true;
          }
        }
      }
      if (event.key !== 'Enter' || !event.shiftKey || event.ctrlKey || event.metaKey || event.altKey
        || event.isComposing || event.keyCode === 229 || view.compositionStarted) return false;
      const model = view.state.field(parsed), selection = view.state.selection;
      if (!model.active || !model.inbox || selection.ranges.length !== 1 || !selection.main.empty) return false;
      const task = model.tasks.find(t => t.status && selection.main.head >= t.from && selection.main.head <= t.to);
      if (!task) return false;
      event.preventDefault();
      if (event.repeat) return true;
      const request = {};
      openRequests.set(view, request);
      const state = view.state.field(openDetails), current = state.opened.get(task.id);
      const focus = () => Array.from(view.contentDOM.querySelectorAll<HTMLElement>('.taskinbox-detail')).find(el => el.dataset.detailId === task.id)?.querySelector<HTMLElement>('.cm-content')?.focus();
      if (current) { focus(); return true; }
      plugin.run(async () => {
        const detail = await plugin.inlineDetail(view, source(view), task.id);
        if (openRequests.get(view) !== request || !views.has(view) || scope(view.state).path !== model.path) return;
        const latest = view.state.field(parsed).tasks.find(t => t.id === task.id);
        if (!latest) return;
        const head = view.state.selection.main.head;
        const shouldFocus = view.hasFocus && head >= latest.from && head <= latest.to;
        const state = view.state.field(openDetails), opened = new Map(state.opened), closed = new Set(state.closed);
        const previous = opened.get(task.id);
        opened.set(task.id, previous?.path === detail.path && previous.draft === detail.draft
          ? previous : { ...detail, id: task.id, inboxPath: model.path });
        closed.delete(task.id);
        view.dispatch({ effects: setDetails.of({ ...state, path: model.path, opened, closed }) });
        if (shouldFocus) focus();
      });
      return true;
    },
  });
  return [...extensions, openDetails, detailDecoration, reconcile, Prec.highest(detailKey), showPanel.compute([parsed], state => {
    const model = state.field(parsed);
    return model.active && model.inbox ? panel : null;
  })];
}
