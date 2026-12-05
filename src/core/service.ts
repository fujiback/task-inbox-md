import { createHash } from 'node:crypto';
import { frontmatter, updateFrontmatter, createDetail, replaceDetailBody, undoPatch } from './frontmatter.ts';
import { parseTasks, inlineChanges, transition, archiveCandidates, validatePaths, isTaskId } from './tasks.ts';
import type { Task, Metadata, Patch, Status, Change } from './tasks.ts';

export interface Paths { inboxPath: string; tasksDirectory: string; archivePath: string }
export interface TaskDocument { path: string; inlineOnly?: boolean; read(): string; change(changes: Change[]): void }
export interface Journal {
  operation: string; source: string; destination: string; id: string; block: string;
  phase: 'prepared' | 'copied' | 'deleting'; afterHash: string;
}
export interface TaskIO {
  read(path: string): Promise<string | null>;
  list(directory: string): string[];
  isOpen(path: string): boolean;
  isEditing?(path: string): boolean;
  create(path: string, text: string): Promise<void>;
  process(path: string, update: (text: string) => string): Promise<string>;
  processOpen?(path: string, update: (text: string) => string): Promise<string>;
  saveJournal(records: Journal[]): Promise<void>;
  notice(message: string): void;
}
export interface Detail { path: string; id?: string; text: string; metadata: Metadata; invalid: boolean; diagnostics: string[] }
export interface Snapshot { doc: TaskDocument; id: string; raw: string; directory: string; detail?: Detail }
const identity = (text: string) => text.replace(/\r?\n$/, '');
const hash = (text: string) => createHash('sha256').update(text).digest('hex');
export const nameId = (path: string, prefixes: readonly string[] = ['TASK']) => {
  const id = /^(\S+-\d+)(?:\s[^/]*)?\.md$/i.exec(path.split('/').at(-1) ?? '')?.[1];
  return id && isTaskId(id, prefixes) ? id : undefined;
};

function detailName(id: string, title: string): string {
  const safe = title.replace(/[\\/:*?"<>|#[\]^\x00-\x1f\x7f]/g, ' ').replace(/\s+/g, ' ').trim();
  const limit = Math.max(0, 180 - new TextEncoder().encode(`${id} .md`).length);
  let suffix = '';
  for (const char of safe) {
    if (new TextEncoder().encode(suffix + char).length > limit) break;
    suffix += char;
  }
  suffix = suffix.replace(/[.\s]+$/u, '');
  return `${id}${suffix ? ` ${suffix}` : ''}.md`;
}

export class TaskService {
  io: TaskIO;
  paths: Paths;
  journal: Journal[];
  clock: () => string;
  busy = false;
  prefixes: readonly string[] = ['TASK'];
  onBusy: () => void = () => {};
  constructor(io: TaskIO, paths: Paths, journal: Journal[] = [], clock = () => new Date().toISOString()) {
    this.io = io; this.paths = paths; this.journal = journal; this.clock = clock;
  }
  async exclusive<T>(work: () => Promise<T>): Promise<T> {
    if (this.busy) throw new Error('別のタスク操作が処理中です');
    this.busy = true; this.onBusy();
    try { return await work(); } finally { this.busy = false; this.onBusy(); }
  }
  private current(doc: TaskDocument, id: string, raw?: string): Task {
    const matches = parseTasks(doc.read(), this.prefixes).filter(t => t.id === id);
    if (matches.length !== 1) throw new Error(`${id}: タスクが消失または重複しています`);
    if (raw !== undefined && matches[0].raw !== raw) throw new Error(`${id}: 操作開始後にタスクが変更されました`);
    return matches[0];
  }
  async findDetail(id: string, directory = this.paths.tasksDirectory): Promise<Detail | undefined> {
    const matches: Detail[] = [];
    for (const path of this.io.list(directory)) {
      const text = await this.io.read(path);
      if (text === null) continue;
      const data = frontmatter(text), filename = nameId(path, this.prefixes);
      if (filename !== id && data.id !== id) continue;
      if (filename && filename !== data.id) throw new Error(`${id}: ファイル名とFrontmatterのidが矛盾しています (${path})`);
      matches.push({ path, text, ...data });
    }
    if (matches.length > 1) throw new Error(`${id}: 詳細ノートが重複しています`);
    return matches[0];
  }
  async capture(doc: TaskDocument, id: string): Promise<Snapshot> {
    const task = this.current(doc, id);
    const directory = this.paths.tasksDirectory;
    const detail = doc.inlineOnly ? undefined : await this.findDetail(id, directory);
    return { doc, id, raw: task.raw, directory, detail };
  }
  async open(snapshot: Snapshot): Promise<string> {
    return this.exclusive(async () => {
      const { doc, id } = snapshot;
      if (doc.inlineOnly) throw new Error('詳細ノート内のタスクは詳細化できません');
      if (snapshot.directory !== this.paths.tasksDirectory) throw new Error('Tasksの設定が変更されました。操作をやり直してください');
      const task = this.current(doc, id, snapshot.raw);
      const existing = await this.findDetail(id, snapshot.directory);
      if (existing) {
        if (task.fields.length || existing.invalid) this.io.notice(`${id}: インラインとの重複・競合または不正な属性があります。データは保持しました。`);
        return existing.path;
      }
      if (task.invalid) throw new Error(`${id}: 不正な属性を先に修正してください`);
      const path = `${snapshot.directory}/${detailName(id, task.title)}`;
      const content = createDetail(id, task.metadata);
      await this.io.create(path, content);
      try {
        if (await this.io.read(path) !== content) throw new Error('生成した詳細が変更されました');
        const current = this.current(doc, id, task.raw);
        doc.change(inlineChanges(current, Object.fromEntries(current.fields.map(f => [f.key, undefined]))));
      } catch (error) {
        this.io.notice(`${id}: 詳細は作成済みです。元の属性は保持しました: ${String(error)}`);
      }
      return path;
    });
  }
  async writeDetailBody(path: string, id: string, expected: string, body: string, check = () => {}) {
    const update = (current: string) => {
      check();
      if (!path.startsWith(`${this.paths.tasksDirectory}/`)) throw new Error('Tasksの設定が変更されました');
      return replaceDetailBody(current, id, expected, body);
    };
    const editing = () => this.io.isEditing?.(path) ?? this.io.isOpen(path);
    if (editing()) {
      if (!this.io.processOpen) throw new Error(`${path}: 編集中のノートに接続できません`);
      return this.io.processOpen(path, update);
    }
    return this.io.process(path, current => {
      if (editing()) throw new Error(`${path}: 編集中のノートに接続できません`);
      return update(current);
    });
  }
  async setStatus(snapshot: Snapshot, status: Status) {
    await this.edit(snapshot, {}, status);
  }
  async edit(snapshot: Snapshot, patch: Patch, status?: Status): Promise<void> {
    return this.exclusive(async () => {
      const { doc, id } = snapshot;
      if (snapshot.directory !== this.paths.tasksDirectory) throw new Error('Tasksの設定が変更されました。操作をやり直してください');
      const task = this.current(doc, id, snapshot.raw);
      if (task.invalid) throw new Error(`${id}: 不正な属性・状態を修正してください`);
      const detail = doc.inlineOnly ? undefined : await this.findDetail(id, snapshot.directory);
      if (snapshot.detail?.path !== detail?.path || snapshot.detail?.text !== detail?.text) throw new Error(`${id}: 詳細が変更されました`);
      if (detail && task.fields.length) throw new Error(`${id}: インラインと詳細の重複・競合を先に解決してください`);
      const metadata = detail?.metadata ?? task.metadata;
      const planned = { ...patch, ...(status ? transition(task.status!, status, metadata, this.clock()) : {}) };
      if (!Object.keys(planned).length && (!status || status === task.status)) return;
      if (!detail) {
        doc.change(inlineChanges(this.current(doc, id, task.raw), planned, status));
        return;
      }
      if (detail.invalid) throw new Error(`${id}: 詳細の属性が不正です`);
      this.assertClosed(detail.path);
      const written = await this.io.process(detail.path, current => {
        this.assertClosed(detail.path);
        this.current(doc, id, task.raw);
        if (current !== detail.text) throw new Error(`${id}: 詳細が変更されました`);
        return updateFrontmatter(current, id, planned);
      });
      try {
        if (status && status !== task.status) {
          const current = this.current(doc, id, task.raw);
          doc.change(inlineChanges(current, {}, status));
        }
      } catch (error) {
        try {
          await this.io.process(detail.path, current => {
            this.assertClosed(detail.path);
            const actual = frontmatter(current), expected = frontmatter(written);
            if (actual.invalid || actual.id !== id || Object.keys(planned).some(key =>
              JSON.stringify(actual.metadata[key as keyof Metadata]) !== JSON.stringify(expected.metadata[key as keyof Metadata]))) {
              throw new Error('同時変更があるため復元できません');
            }
            return updateFrontmatter(current, id, undoPatch(detail.metadata, planned));
          });
        } catch (recovery) { this.io.notice(`${id}: 状態と日時の不整合を確認してください: ${String(recovery)}`); }
        throw error;
      }
    });
  }
  private assertClosed(path: string) {
    if (this.io.isOpen(path)) throw new Error(`${path} をすべてのペインで閉じてから再実行してください`);
  }
  private async save(records: Journal[]) {
    await this.io.saveJournal(records);
    this.journal = records;
  }
  async archive(doc: TaskDocument): Promise<{ moved: number; skipped: string[] }> {
    return this.exclusive(async () => {
      const paths = validatePaths(this.paths.inboxPath, this.paths.tasksDirectory, this.paths.archivePath);
      if (doc.path !== paths.inboxPath) throw new Error('Inboxをアクティブにしてください');
      const sourceText = doc.read();
      const { candidates, skipped } = archiveCandidates(sourceText, parseTasks(sourceText, this.prefixes));
      if (!candidates.length) return { moved: 0, skipped };
      this.assertClosed(paths.archivePath);
      const before = await this.io.read(paths.archivePath);
      if (before !== null && isTaskId(frontmatter(before).id ?? '', this.prefixes)) throw new Error('Doneはタスク詳細ノートと兼用できません');
      const existing = parseTasks(before ?? '', this.prefixes);
      const selected: Task[] = [], fresh: Task[] = [];
      for (const task of candidates) {
        const matches = existing.filter(t => t.id === task.id);
        const record = this.journal.find(r => r.source === doc.path && r.destination === paths.archivePath
          && r.id === task.id && identity(r.block) === identity(task.block));
        if (!matches.length) { fresh.push(task); selected.push(task); }
        else if (matches.length === 1 && identity(matches[0].block) === identity(task.block) && record
          && record.phase === 'copied') selected.push(task);
        else skipped.push(`${task.id}: 由来不明の重複・競合、または削除成否が不明です。両方を保持し、内容を手動確認してください`);
      }
      if (!selected.length) return { moved: 0, skipped };
      const eol = (before ?? doc.read()).includes('\r\n') ? '\r\n' : '\n';
      let after = before ?? '';
      if (fresh.length && after && !after.endsWith('\n')) after += eol;
      after += fresh.map(t => t.block + (t.block.endsWith('\n') ? '' : eol)).join('');
      const operation = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const records = selected.map(t => ({ operation, source: doc.path, destination: paths.archivePath,
        id: t.id, block: t.block, phase: 'prepared' as const, afterHash: hash(after) }));
      const other = this.journal.filter(r => !records.some(n => n.source === r.source && n.destination === r.destination && n.id === r.id));
      await this.save([...other, ...records]);
      if (fresh.length) {
        this.assertClosed(paths.archivePath);
        if (before === null) await this.io.create(paths.archivePath, after);
        else await this.io.process(paths.archivePath, current => {
          this.assertClosed(paths.archivePath);
          if (current !== before) throw new Error('Doneが変更されました。Inboxを保持しました');
          return after;
        });
      }
      this.assertClosed(paths.archivePath);
      const persisted = await this.io.read(paths.archivePath);
      if (persisted !== after) throw new Error('Doneの保存を確認できません。Inboxを保持しました');
      await this.save([...other, ...records.map(r => ({ ...r, phase: 'copied' as const }))]);
      // Persist ambiguity BEFORE editing. A crash or cleanup-save failure must not
      // leave a copied record that can later authorize deleting an Undo resurrection.
      await this.save(this.journal.map(r => records.some(n => n.source === r.source && n.destination === r.destination && n.id === r.id)
        ? { ...r, phase: 'deleting' as const } : r));
      this.assertClosed(paths.archivePath);
      const verified = await this.io.read(paths.archivePath);
      if (verified !== after) throw new Error('Doneが変更されました。Inboxを保持しました');
      this.assertClosed(paths.archivePath);
      const currentText = doc.read();
      const current = archiveCandidates(currentText, parseTasks(currentText, this.prefixes)).candidates;
      const safe = selected.flatMap(original => {
        const matches = current.filter(t => t.id === original.id && identity(t.block) === identity(original.block));
        if (matches.length !== 1) { skipped.push(`${original.id}: 元タスクが変更されたため保持しました`); return []; }
        return matches;
      });
      try {
        doc.change(safe.map(t => ({ from: t.blockFrom, to: t.blockTo, text: '' })));
      } catch (error) {
        // Only a source that is demonstrably untouched can retry automatically.
        const untouchedText = doc.read();
        const untouched = archiveCandidates(untouchedText, parseTasks(untouchedText, this.prefixes)).candidates;
        try {
          await this.save(this.journal.map(r => safe.some(t => t.id === r.id && r.source === doc.path
            && r.destination === paths.archivePath && untouched.some(u => u.id === t.id && identity(u.block) === identity(t.block)))
            ? { ...r, phase: 'copied' as const } : r));
        } catch (recovery) { this.io.notice(`復旧記録の保存に失敗しました。両文書を保持して確認してください: ${String(recovery)}`); }
        throw error;
      }
      await this.save(this.journal.filter(r => !safe.some(t => t.id === r.id && r.source === doc.path && r.destination === paths.archivePath)));
      return { moved: safe.length, skipped };
    });
  }
}
