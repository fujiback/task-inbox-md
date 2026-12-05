import { Plugin, MarkdownView, Modal, Notice, TFile, TFolder, editorInfoField } from 'obsidian';
import { Transaction } from '@codemirror/state';
import { isolateHistory } from '@codemirror/commands';
import type { Editor, MarkdownFileInfo, Menu } from 'obsidian';
import type { EditorView } from '@codemirror/view';
import { createTaskExtension, refreshEffect } from './editor.ts';
import { defaults, TaskInboxSettings, validColor } from './settings.ts';
import type { Settings, Label } from './settings.ts';
import { DueModal, LabelsModal, StatusModal } from './dialogs.ts';
import { TaskService, nameId } from './core/service.ts';
import type { Detail, Journal, Snapshot, TaskDocument, TaskIO } from './core/service.ts';
import { detailBody, frontmatter } from './core/frontmatter.ts';
import { InlineDetailDraft } from './inline-detail.ts';
import { textChange } from './core/text-change.ts';
import { assignIdChange, nextId, nextStatus, parseTasks, validatePaths, isTaskId, validPrefix } from './core/tasks.ts';
import type { EnterCandidate } from './core/auto-assign.ts';
import type { Task, Status } from './core/tasks.ts';

type Action = 'open' | 'cycle' | 'flag' | 'labels' | 'due' | 'clear-due' | 'status' | Status;
type Counter = 'taskParse' | 'metadataIO' | 'widgetCreate' | 'panelCreate';

export default class TaskInboxPlugin extends Plugin {
  settings: Settings = structuredClone(defaults);
  service!: TaskService;
  views = new Set<EditorView>();
  inlineViews = new Set<EditorView>();
  private drafts = new Map<EditorView, Map<string, { file: TFile; draft: InlineDetailDraft }>>();
  stats: Record<string, Partial<Record<Counter, number>>> = {};
  contextTarget?: { editor: Editor; path: string; id: string; time: number };
  private index = new Map<string, Detail[]>();
  private cache = new Map<string, Detail>();
  private saveQueue: Promise<void> = Promise.resolve();
  private autoAssignQueue: Promise<void> = Promise.resolve();
  private inlineIdHighWater = new Map<string, string>();
  private records: Journal[] = [];
  private invalidJournal: unknown;
  private disposed = false;
  private refreshPending = false;
  private refreshedViews = new WeakSet<EditorView>();
  private cacheRevision = new Map<string, number>();
  private dialogs = new Set<Modal>();

  async onload() {
    const data = await this.loadData() as { settings?: Partial<Settings>; journal?: unknown } | null;
    const stored = data?.settings ?? {};
    if (typeof stored.idPrefix === 'string' && validPrefix(stored.idPrefix)) this.settings.idPrefix = stored.idPrefix;
    this.settings.knownPrefixes = [...new Set(['TASK', ...(Array.isArray(stored.knownPrefixes) ? stored.knownPrefixes.filter((p): p is string => typeof p === 'string' && validPrefix(p)) : []), this.settings.idPrefix])];
    for (const key of ['inboxPath', 'tasksDirectory', 'archivePath'] as const) if (typeof stored[key] === 'string') this.settings[key] = stored[key];
    for (const key of ['enabled', 'showElapsed', 'showDue', 'hideInlineMetadata', 'showCompletedMetadata'] as const) if (typeof stored[key] === 'boolean') this.settings[key] = stored[key];
    this.settings.labels = Object.create(null) as Record<string, Label>;
    for (const [id, label] of Object.entries(stored.labels ?? {})) {
      if (/^[a-zA-Z0-9_-]+$/.test(id) && label && typeof label.name === 'string' && typeof label.color === 'string' && validColor(label.color)) this.settings.labels[id] = label;
    }
    if (data?.journal !== undefined) {
      if (Array.isArray(data.journal) && data.journal.every(r => r && ['operation', 'source', 'destination', 'id', 'block', 'afterHash'].every(k => typeof r[k] === 'string') && ['prepared', 'copied', 'deleting'].includes(r.phase))) this.records = data.journal;
      else { this.invalidJournal = data.journal; new Notice('TaskInbox.md: 復旧記録が不正です。data.jsonのjournalを確認してください。Archive Completedは停止します。', 0); }
    }
    const io: TaskIO = {
      read: async path => { this.count(path, 'metadataIO'); const file = this.app.vault.getFileByPath(path); return file ? this.app.vault.read(file) : null; },
      list: directory => this.markdownFilesIn(directory).map(f => f.path),
      isOpen: path => this.app.workspace.getLeavesOfType('markdown').some(l => (l.view as MarkdownView).file?.path === path),
      isEditing: path => this.app.workspace.getLeavesOfType('markdown').some(l => {
        const view = l.view as MarkdownView;
        return view.file?.path === path && view.getMode() === 'source';
      }),
      create: async (path, text) => { await this.ensureFolders(path); await this.app.vault.create(path, text); },
      process: async (path, update) => {
        const file = this.app.vault.getFileByPath(path); if (!file) throw new Error(`${path} が見つかりません`);
        return this.app.vault.process(file, update);
      },
      processOpen: async (path, update) => {
        const file = this.app.vault.getFileByPath(path);
        const views = this.app.workspace.getLeavesOfType('markdown').map(leaf => leaf.view as MarkdownView)
          .filter(view => view.file === file && file !== null && view.getMode() === 'source');
        if (!file || !views.length) throw new Error(`${path}: 編集中のノートに接続できません`);
        const editor = views[0].editor, before = editor.getValue();
        if (views.some(view => view.editor.getValue() !== before)) throw new Error(`${path}: ペイン間の内容が一致しません`);
        const after = update(before);
        if (after !== before) {
          const change = textChange(before, after);
          editor.replaceRange(change.insert, editor.offsetToPos(change.from), editor.offsetToPos(change.to));
          if (editor.getValue() !== after) throw new Error(`${path}: 編集結果を確認できません`);
          this.observeDetailEditors(path, after);
        }
        return after;
      },
      saveJournal: async records => {
        if (this.invalidJournal !== undefined) throw new Error('不正な復旧記録を先に確認してください');
        this.records = structuredClone(records); await this.persist();
      },
      notice: message => { new Notice(`TaskInbox.md: ${message}`, 12000); },
    };
    this.service = new TaskService(io, { ...this.settings }, this.records);
    this.service.prefixes = this.settings.knownPrefixes;
    this.service.onBusy = () => this.refresh();
    this.addSettingTab(new TaskInboxSettings(this.app, this));
    this.addRibbonIcon('inbox', 'Open Inbox', () => this.run(() => this.openInbox()));
    this.addCommand({ id: 'open-inbox', name: 'Open Inbox', callback: () => this.run(() => this.openInbox()) });
    this.addCommand({ id: 'create-task', name: 'Create Task', callback: () => this.run(() => this.createTask()) });
    this.addCommand({ id: 'assign-task-id', name: 'Assign Task ID', editorCheckCallback: (checking, editor, info) => {
      if (!this.taskScope(info.file?.path)) return false;
      if (!checking) this.run(() => this.assignTaskId(editor, info)); return true;
    } });
    this.addCommand({ id: 'toggle-decorations', name: 'Toggle Decorations', callback: () => { this.settings.enabled = !this.settings.enabled; this.run(() => this.saveSettings()); } });
    this.addCommand({ id: 'validate-tasks', name: 'Validate Tasks', callback: () => this.run(() => this.validateTasks()) });
    const actions: [string, string, Action][] = [
      ['open-task', 'Open Task / Materialize Task', 'open'], ['set-status', 'Set Task Status', 'status'],
      ['toggle-flag', 'Toggle Flag', 'flag'], ['set-labels', 'Set Labels', 'labels'],
      ['set-due-date', 'Set Due Date', 'due'], ['clear-due-date', 'Clear Due Date', 'clear-due'],
    ];
    for (const status of ['TODO', 'WIP', 'DONE', 'CANCELLED'] as const) actions.push([`status-${status.toLowerCase()}`, `Set Task Status: ${status}`, status]);
    for (const [id, name, action] of actions) this.addCommand({ id, name, editorCheckCallback: (checking, editor, info) => {
      if (!this.taskScope(info.file?.path) || (action === 'open' && !this.managed(info.file?.path))) return false;
      const task = this.taskAt(editor); if (!task) return false;
      if (!checking) this.act(this.document(editor, info), task.id, action); return true;
    } });
    this.addCommand({ id: 'archive-completed', name: 'Archive Completed', editorCheckCallback: (checking, editor, info) => {
      if (!this.managed(info.file?.path)) return false;
      if (!checking) this.run(async () => { this.reportArchive(await this.service.archive(this.document(editor, info))); }); return true;
    } });
    this.registerEditorExtension(createTaskExtension(this));
    this.registerEvent(this.app.workspace.on('editor-menu', (menu, editor, info) => this.addMenu(menu, editor, info)));
    this.registerEvent(this.app.workspace.on('file-open', () => this.refresh()));
    this.registerEvent(this.app.workspace.on('editor-change', (editor, info) => {
      if (info.file?.path.startsWith(`${this.settings.tasksDirectory}/`)) {
        this.cacheText(info.file.path, editor.getValue());
        this.observeDetailEditors(info.file.path, editor.getValue());
      }
    }));
    const changed = (file: TFile) => { if (file.extension === 'md' && file.path.startsWith(`${this.settings.tasksDirectory}/`)) this.run(() => this.cacheFile(file)); };
    this.registerEvent(this.app.vault.on('create', file => { if (file instanceof TFile) changed(file); }));
    this.registerEvent(this.app.vault.on('modify', file => { if (file instanceof TFile) changed(file); }));
    this.registerEvent(this.app.vault.on('delete', file => {
      if (!this.touchesTasks(file.path)) return;
      let changed = false;
      for (const path of this.cache.keys()) if (path === file.path || path.startsWith(`${file.path}/`)) { this.cache.delete(path); changed = true; }
      if (changed) this.reindex();
    }));
    this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
      if (!this.touchesTasks(oldPath) && !this.touchesTasks(file.path)) return;
      let removed = false;
      for (const path of this.cache.keys()) if (path === oldPath || path.startsWith(`${oldPath}/`)) { this.cache.delete(path); removed = true; }
      if (removed) this.reindex();
      if (file instanceof TFile) changed(file);
      else this.run(() => this.rebuildIndex());
    }));
    this.registerInterval(window.setInterval(() => this.refresh(), 1000));
    this.app.workspace.onLayoutReady(() => this.run(async () => {
      await this.rebuildIndex();
      if (this.records.length) new Notice('TaskInbox.md: 未完了の移動記録があります。起動時の自動削除は行いません。Validate TasksとArchive Completedで確認できます。', 12000);
    }));
  }
  onunload() { this.disposed = true; for (const dialog of this.dialogs) dialog.close(); this.dialogs.clear(); this.views.clear(); this.inlineViews.clear(); }
  private openDialog(dialog: Modal) {
    this.dialogs.add(dialog);
    const close = dialog.onClose.bind(dialog);
    dialog.onClose = () => { this.dialogs.delete(dialog); close(); };
    dialog.open();
  }
  count(path: string, counter: Counter) { const stats = this.stats[path] ??= {}; stats[counter] = (stats[counter] ?? 0) + 1; }
  configurationError(): string {
    try { validatePaths(this.settings.inboxPath, this.settings.tasksDirectory, this.settings.archivePath); return ''; }
    catch (error) { return String(error); }
  }
  openSettings() {
    const setting = (this.app as typeof this.app & { setting?: { open?: () => void; openTabById?: (id: string) => void } }).setting;
    if (typeof setting?.open !== 'function' || typeof setting.openTabById !== 'function') {
      new Notice('TaskInbox.md: Obsidianの設定からTaskInbox.mdを開いてください。'); return;
    }
    setting.open(); setting.openTabById(this.manifest.id);
  }
  managed(path?: string): boolean { return Boolean(path && !this.configurationError() && path === this.settings.inboxPath); }
  taskScope(path?: string): 'inbox' | 'detail' | undefined {
    if (this.managed(path)) return 'inbox';
    if (path && path.startsWith(`${this.settings.tasksDirectory}/`) && !this.configurationError()) {
      const detail = this.cache.get(path);
      if (detail?.id && isTaskId(detail.id, this.settings.knownPrefixes)) return 'detail';
    }
  }
  run(work: () => Promise<unknown>) {
    void work().catch(error => { console.error('TaskInbox.md', error); new Notice(`TaskInbox.md: ${error instanceof Error ? error.message : String(error)}`, 12000); }).finally(() => this.refresh());
  }
  refresh() {
    if (this.disposed || this.refreshPending) return;
    this.refreshPending = true;
    queueMicrotask(() => {
      this.refreshPending = false;
      if (!this.disposed) {
        for (const view of this.views) {
          const targeted = Boolean(this.taskScope(view.state.field(editorInfoField, false)?.file?.path));
          if (targeted || this.refreshedViews.has(view)) view.dispatch({ effects: refreshEffect.of(null) });
          if (targeted) this.refreshedViews.add(view); else this.refreshedViews.delete(view);
        }
        for (const view of this.inlineViews) view.dispatch({ effects: refreshEffect.of(null) });
      }
    });
  }
  private persist() {
    const state = structuredClone({ settings: this.settings, journal: this.invalidJournal ?? this.records });
    const operation = this.saveQueue.catch(() => {}).then(() => this.saveData(state));
    this.saveQueue = operation; return operation;
  }
  async saveSettings() {
    const previous = this.service.paths.tasksDirectory;
    const previousPrefixes = JSON.stringify(this.service.prefixes);
    this.service.prefixes = this.settings.knownPrefixes;
    if (!this.configurationError()) Object.assign(this.settings, validatePaths(this.settings.inboxPath, this.settings.tasksDirectory, this.settings.archivePath));
    this.service.paths = { inboxPath: this.settings.inboxPath, tasksDirectory: this.settings.tasksDirectory, archivePath: this.settings.archivePath };
    await this.persist();
    if (previous !== this.settings.tasksDirectory || previousPrefixes !== JSON.stringify(this.settings.knownPrefixes)) await this.rebuildIndex();
    this.refresh();
  }
  document(editor: Editor, info: MarkdownFileInfo): TaskDocument {
    const path = info.file?.path; if (!path) throw new Error('ファイルが開かれていません');
    const scope = this.taskScope(path);
    const check = () => { if (this.disposed || info.file?.path !== path || !scope || this.taskScope(path) !== scope) throw new Error('対象ファイルまたはプラグインが切り替わりました'); };
    return { path, inlineOnly: scope === 'detail', read: () => { check(); return editor.getValue(); }, change: changes => {
      check(); if (!changes.length) return;
      const scroll = editor.getScrollInfo();
      const view = [...this.views].find(v => v.state.field(editorInfoField, false)?.editor === editor);
      if (!view) throw new Error('対象エディタへの接続が失われました');
      // Public CM annotation keeps a task operation separate from adjacent typing/line moves.
      view.dispatch({ changes: changes.map(c => ({ from: c.from, to: c.to, insert: c.text })),
        annotations: [Transaction.userEvent.of('input.taskinbox'), isolateHistory.of('full')] });
      editor.scrollTo(scroll.left, scroll.top);
    } };
  }
  async inlineDetail(view: EditorView, doc: TaskDocument, id: string) {
    const path = await this.service.open(await this.service.capture(doc, id));
    const file = this.app.vault.getFileByPath(path);
    if (!file) throw new Error('詳細ノートが見つかりません');
    const views = this.app.workspace.getLeavesOfType('markdown').map(leaf => leaf.view as MarkdownView).filter(item => item.file === file && item.getMode() === 'source');
    const text = views.length ? views[0].editor.getValue() : await this.app.vault.read(file);
    if (views.some(item => item.editor.getValue() !== text)) throw new Error(`${path}: ペイン間の内容が一致しません`);
    return this.detailDraft(view, id, file, text);
  }
  existingInlineDetail(view: EditorView, id: string) {
    const details = this.index.get(id) ?? [];
    if (details.length !== 1 || details[0].invalid || details[0].id !== id) return undefined;
    const detail = details[0], file = this.app.vault.getFileByPath(detail.path);
    if (!file) return undefined;
    return this.detailDraft(view, id, file, detail.text);
  }
  private detailDraft(view: EditorView, id: string, file: TFile, text: string) {
    const path = file.path;
    const drafts = this.drafts.get(view) ?? new Map<string, { file: TFile; draft: InlineDetailDraft }>();
    this.drafts.set(view, drafts);
    const existing = drafts.get(path);
    if (existing?.file === file) {
      if (!existing.draft.changed && !existing.draft.dirty) existing.draft.observe(detailBody(text, id));
      return { path, draft: existing.draft };
    }
    const body = detailBody(text, id);
    const draft = new InlineDetailDraft(body, (base, next) => this.service.writeDetailBody(path, id, base, next, () => {
      if (this.app.vault.getFileByPath(path) !== file) throw new Error('詳細ノートが移動または削除されました');
    }), message => new Notice(`TaskInbox.md: ${message}`, 12000));
    drafts.set(path, { file, draft });
    return { path, draft };
  }
  forgetDrafts(view: EditorView) { this.drafts.delete(view); }
  private observeDetailEditors(path: string, text: string) {
    const data = frontmatter(text);
    if (!data.id || data.invalid) return;
    const views = this.app.workspace.getLeavesOfType('markdown').map(leaf => leaf.view as MarkdownView)
      .filter(view => view.file?.path === path && view.getMode() === 'source');
    if (views.some(view => view.editor.getValue() !== text)) return;
    const body = detailBody(text, data.id), file = this.app.vault.getFileByPath(path);
    for (const drafts of this.drafts.values()) {
      const entry = drafts.get(path);
      if (entry?.file === file) entry.draft.observe(body);
    }
  }
  private taskAt(editor: Editor): Task | undefined {
    const offset = editor.posToOffset(editor.getCursor());
    return parseTasks(editor.getValue(), this.settings.knownPrefixes).find(t => offset >= t.from && offset <= t.to);
  }
  private async ensureFolders(path: string) {
    const parts = path.split('/').slice(0, -1);
    for (let i = 1; i <= parts.length; i++) {
      const directory = parts.slice(0, i).join('/'), existing = this.app.vault.getAbstractFileByPath(directory);
      if (existing && !(existing instanceof TFolder)) throw new Error(`${directory} はフォルダではありません`);
      if (!existing) { try { await this.app.vault.createFolder(directory); } catch (error) { if (!(this.app.vault.getAbstractFileByPath(directory) instanceof TFolder)) throw error; } }
    }
  }
  private touchesTasks(path: string) {
    const directory = this.settings.tasksDirectory;
    return Boolean(directory && (path === directory || path.startsWith(`${directory}/`) || directory.startsWith(`${path}/`)));
  }
  async openInbox(): Promise<MarkdownView> {
    const error = this.configurationError(); if (error) throw new Error(error);
    let file = this.app.vault.getFileByPath(this.settings.inboxPath);
    if (!file) { await this.ensureFolders(this.settings.inboxPath); file = await this.app.vault.create(this.settings.inboxPath, '# Inbox\n'); }
    const existing = this.app.workspace.getLeavesOfType('markdown').find(l => (l.view as MarkdownView).file?.path === file!.path);
    const leaf = existing ?? this.app.workspace.getLeaf('tab');
    if (existing) await this.app.workspace.revealLeaf(existing); else await leaf.openFile(file, { state: { mode: 'source' } });
    return leaf.view as MarkdownView;
  }
  private markdownFilesIn(directory: string): TFile[] {
    const root = this.app.vault.getAbstractFileByPath(directory);
    if (!(root instanceof TFolder)) return [];
    const result: TFile[] = [], folders = [root];
    while (folders.length) for (const child of folders.pop()!.children) {
      if (child instanceof TFolder) folders.push(child);
      else if (child instanceof TFile && child.extension === 'md') result.push(child);
    }
    return result;
  }
  private async allIds() {
    const ids = [...this.inlineIdHighWater.values()], diagnostics: string[] = [], occurrences = new Map<string, string[]>();
    let inconsistentEditors = false;
    const files = new Map<string, TFile>();
    for (const file of this.markdownFilesIn(this.settings.tasksDirectory)) files.set(file.path, file);
    for (const path of [this.settings.inboxPath, this.settings.archivePath]) {
      const file = this.app.vault.getFileByPath(path); if (file) files.set(file.path, file);
    }
    for (const file of files.values()) {
      const editors = this.app.workspace.getLeavesOfType('markdown').map(l => l.view as MarkdownView).filter(v => v.file?.path === file.path);
      const text = editors[0]?.editor.getValue() ?? await this.app.vault.read(file);
      if (editors.some(v => v.editor.getValue() !== text)) {
        inconsistentEditors = true;
        diagnostics.push(`${file.path}: ペイン間の内容が一致しません`);
      }
      const inlineOnly = this.taskScope(file.path) === 'detail';
      for (const task of parseTasks(text, this.settings.knownPrefixes)) {
        ids.push(task.id); const places = occurrences.get(task.id) ?? []; places.push(file.path); occurrences.set(task.id, places);
        const { metadata, diagnostics: issues } = this.metadata(task, inlineOnly);
        diagnostics.push(...issues.map(d => `${file.path} ${task.id}: ${d}`));
        if ((task.status === 'WIP' && !metadata.started) || (task.status !== 'DONE' && metadata.completed) || (task.status !== 'CANCELLED' && metadata.cancelled)) diagnostics.push(`${file.path} ${task.id}: 状態と日時の不整合`);
      }
      const id = frontmatter(text).id; if (id && isTaskId(id, this.settings.knownPrefixes)) ids.push(id);
      const filename = nameId(file.path, this.settings.knownPrefixes); if (filename) ids.push(filename);
    }
    for (const view of this.inlineViews) ids.push(...parseTasks(view.state.doc.toString(), this.settings.knownPrefixes).map(task => task.id));
    for (const [id, files] of occurrences) if (files.length > 1) diagnostics.push(`${id}: 一覧ID重複 (${files.join(', ')})`);
    return { ids, diagnostics, inconsistentEditors };
  }
  async createTask() {
    await this.service.exclusive(async () => {
      const view = await this.openInbox(), prefix = this.settings.idPrefix;
      const ids = (await this.allIds()).ids;
      if (prefix !== this.settings.idPrefix) throw new Error('採番中に接頭辞が変更されました。再実行してください');
      const id = nextId(ids, prefix);
      const doc = this.document(view.editor, view), text = doc.read(), eol = text.includes('\r\n') ? '\r\n' : '\n';
      const separator = text && !text.endsWith('\n') ? eol : '';
      doc.change([{ from: text.length, to: text.length, text: `${separator}- [ ] ${id}  [created:: ${new Date().toISOString()}]${eol}` }]);
      view.editor.setCursor(view.editor.offsetToPos(text.length + separator.length + `- [ ] ${id} `.length)); view.editor.focus();
    });
  }
  private async assignTaskId(editor: Editor, info: MarkdownFileInfo) {
    await this.service.exclusive(async () => {
      const doc = this.document(editor, info), before = doc.read(), offset = editor.posToOffset(editor.getCursor());
      const prefix = this.settings.idPrefix, ids = (await this.allIds()).ids;
      if (prefix !== this.settings.idPrefix) throw new Error('採番中に接頭辞が変更されました。再実行してください');
      const id = nextId(ids, prefix);
      if (doc.read() !== before) throw new Error('採番中に文書が変更されました。再実行してください');
      doc.change([assignIdChange(before, offset, id, new Date().toISOString(), this.settings.knownPrefixes)]);
    });
  }
  async assignAfterEnter(doc: TaskDocument, current: () => EnterCandidate | null) {
    const operation = this.autoAssignQueue.then(() => this.service.exclusive(async () => {
      if (!current()) return;
      const prefix = this.settings.idPrefix;
      const { ids, inconsistentEditors } = await this.allIds();
      if (prefix !== this.settings.idPrefix) throw new Error('採番中に接頭辞が変更されました。再実行してください');
      if (inconsistentEditors) {
        throw new Error('ペイン間の内容が一致しません。自動採番を中止しました');
      }
      const candidate = current();
      if (!candidate) return;
      const text = doc.read();
      if (text.slice(candidate.from, candidate.to) !== candidate.raw) return;
      const id = nextId([...ids, ...parseTasks(text, this.settings.knownPrefixes).map(task => task.id)], prefix);
      doc.change([assignIdChange(text, candidate.to, id, new Date().toISOString(), this.settings.knownPrefixes)]);
      // The child editor can be closed before its async write reaches disk.
      if (doc.inlineOnly) this.inlineIdHighWater.set(prefix, id);
    }));
    this.autoAssignQueue = operation.catch(() => {});
    return operation;
  }
  act(doc: TaskDocument, id: string, action: Action, expected?: Snapshot) {
    this.run(async () => {
      const snapshot = expected ?? await this.service.capture(doc, id), task = parseTasks(doc.read(), this.settings.knownPrefixes).find(t => t.id === id);
      if (!task || task.raw !== snapshot.raw) throw new Error('操作開始後にタスクが変更されました');
      const metadata = snapshot.detail?.metadata ?? task.metadata;
      const restore = () => { if (this.disposed) return; const view = this.app.workspace.getLeavesOfType('markdown').map(l => l.view as MarkdownView).find(v => v.file?.path === doc.path); view?.editor.focus(); };
      if (action === 'open') {
        const path = await this.service.open(snapshot); await this.rebuildIndex();
        const file = this.app.vault.getFileByPath(path); if (!file) throw new Error('詳細ノートが見つかりません');
        const existing = this.app.workspace.getLeavesOfType('markdown').find(l => (l.view as MarkdownView).file?.path === path);
        if (existing) await this.app.workspace.revealLeaf(existing); else await this.app.workspace.getLeaf('tab').openFile(file);
      } else if (action === 'flag') await this.service.edit(snapshot, { flagged: metadata.flagged ? undefined : true });
      else if (action === 'clear-due') await this.service.edit(snapshot, { due: undefined });
      else if (action === 'due') this.openDialog(new DueModal(this.app, metadata.due, date => this.run(() => this.service.edit(snapshot, { due: date })), restore));
      else if (action === 'labels') this.openDialog(new LabelsModal(this.app, metadata.labels ?? [], this.settings.labels, labels => this.run(() => this.service.edit(snapshot, { labels: labels.length ? labels : undefined })), restore));
      else if (action === 'status') this.openDialog(new StatusModal(this.app, state => this.run(() => this.service.setStatus(snapshot, state))));
      else await this.service.setStatus(snapshot, action === 'cycle' ? nextStatus(task.status!) : action);
    });
  }
  private addMenu(menu: Menu, editor: Editor, info: MarkdownFileInfo) {
    if (!this.taskScope(info.file?.path)) return;
    const pointer = this.contextTarget;
    const task = pointer && pointer.editor === editor && pointer.path === info.file?.path && Date.now() - pointer.time < 1000
      ? parseTasks(editor.getValue(), this.settings.knownPrefixes).find(t => t.id === pointer.id) : this.taskAt(editor);
    if (!task) return;
    const doc = this.document(editor, info), metadata = this.metadata(task, doc.inlineOnly).metadata;
    const details = doc.inlineOnly ? [] : this.index.get(task.id) ?? [];
    const snapshot: Snapshot = { doc, id: task.id, raw: task.raw, directory: this.settings.tasksDirectory,
      detail: details.length === 1 ? details[0] : undefined };
    menu.addSeparator();
    for (const [title, icon, action] of [
      [metadata.flagged ? 'フラグを解除' : 'フラグを設定', 'flag', 'flag'], ['ラベルを設定…', 'tags', 'labels'],
      ['期限を設定…', 'calendar', 'due'], ['期限を解除', 'calendar-x', 'clear-due'],
      ['状態を設定…', 'circle-check', 'status'], ['詳細を開く', 'file-text', 'open'],
    ] as const) {
      if (action === 'open' && doc.inlineOnly) continue;
      menu.addItem(item => item.setTitle(title).setIcon(icon).onClick(() => this.act(doc, task.id, action, snapshot)));
    }
  }
  metadata(task: Task, inlineOnly = false) {
    if (inlineOnly) return { metadata: task.metadata, diagnostics: task.diagnostics };
    const details = this.index.get(task.id) ?? [], diagnostics = [...task.diagnostics];
    if (details.length > 1) diagnostics.push('詳細ノートのID重複');
    const detail = details.length === 1 ? details[0] : undefined;
    if (detail) { diagnostics.push(...detail.diagnostics); if (task.fields.length) diagnostics.push('インラインとFrontmatterの重複・競合'); }
    return { metadata: detail?.metadata ?? task.metadata, diagnostics };
  }
  private cacheText(path: string, text: string) {
    const data = frontmatter(text), filename = nameId(path, this.settings.knownPrefixes);
    if (filename && filename !== data.id) { data.invalid = true; data.diagnostics.push('ファイル名とFrontmatterのidが矛盾'); }
    this.cache.set(path, { path, text, ...data }); this.reindex();
  }
  private async cacheFile(file: TFile) {
    const path = file.path;
    const revision = (this.cacheRevision.get(path) ?? 0) + 1; this.cacheRevision.set(path, revision);
    const text = await this.app.vault.read(file);
    if (file.path === path && path.startsWith(`${this.settings.tasksDirectory}/`)
      && this.cacheRevision.get(path) === revision && this.app.vault.getFileByPath(path) === file) this.cacheText(path, text);
  }
  private reindex() {
    this.index.clear();
    for (const detail of this.cache.values()) for (const id of new Set([nameId(detail.path, this.settings.knownPrefixes), detail.id])) {
      if (id && isTaskId(id, this.settings.knownPrefixes)) { const matches = this.index.get(id) ?? []; matches.push(detail); this.index.set(id, matches); }
    }
    this.refresh();
  }
  private async rebuildIndex() {
    this.cache.clear();
    for (const file of this.markdownFilesIn(this.settings.tasksDirectory)) await this.cacheFile(file);
    this.reindex();
  }
  private async validateTasks() {
    await this.rebuildIndex(); const { diagnostics } = await this.allIds();
    for (const [id, details] of this.index) {
      if (details.length > 1) diagnostics.push(`${id}: 詳細ノート重複`);
      diagnostics.push(...details.flatMap(d => d.diagnostics.map(message => `${d.path}: ${message}`)));
    }
    if (this.records.length) diagnostics.push(`未完了の移動記録: ${this.records.map(r => r.id).join(', ')}`);
    new Notice(diagnostics.length ? `TaskInbox.md:\n${diagnostics.join('\n')}` : 'TaskInbox.md: タスクの問題は見つかりませんでした', diagnostics.length ? 0 : 5000);
  }
  reportArchive(result: { moved: number; skipped: string[] }) {
    new Notice(`Archive Completed: ${result.moved}件移動${result.skipped.length ? `、${result.skipped.length}件スキップ\n${result.skipped.join('\n')}` : ''}`, 10000);
  }
}
