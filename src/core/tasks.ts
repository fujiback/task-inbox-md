import { parser, GFM } from '@lezer/markdown';

export type Status = 'TODO' | 'WIP' | 'DONE' | 'CANCELLED';
export const markers: Record<Status, string> = { TODO: ' ', WIP: '/', DONE: 'x', CANCELLED: '-' };
export const keys = ['created', 'due', 'started', 'completed', 'cancelled', 'flagged', 'labels'] as const;
export type Key = typeof keys[number];
export interface Metadata {
  created?: string; due?: string; started?: string; completed?: string; cancelled?: string;
  flagged?: boolean; labels?: string[];
}
export type Patch = { [K in Key]?: Metadata[K] | undefined };
export interface Change { from: number; to: number; text: string }
export interface Task {
  id: string; title: string; status: Status | null; raw: string;
  from: number; to: number; markerFrom: number; idFrom: number;
  blockFrom: number; blockTo: number; block: string; topLevel: boolean;
  unsafe: boolean; unfinishedChild: boolean;
  metadata: Metadata; fields: { key: Key; from: number; to: number }[];
  invalid: boolean; diagnostics: string[];
}
const markdown = parser.configure(GFM);
const checklist = /^([ \t]*)(?:[-+*]|\d+[.)])\s+\[([^\]])\]\s+(\S+-\d+)(?=\s|$)(.*)$/;
export const validPrefix = (value: string) => Boolean(value) && !/[\s\\/:*?"<>|#[\]^`\x00-\x1f\x7f]/u.test(value) && !value.startsWith('.');
export const isTaskId = (id: string, prefixes: readonly string[] = ['TASK']) => prefixes.some(prefix => id.startsWith(`${prefix}-`) && /^\d+$/.test(id.slice(prefix.length + 1)));
const dayNumber = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;

export function parseDate(value: string): { date: Date; dateOnly: boolean } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:\d{2}))?$/.exec(value);
  if (!match) return null;
  const [, y, m, d, h, min, sec, zone] = match;
  const year = Number(y), month = Number(m), day = Number(d);
  if (year < 100 || month < 1 || month > 12 || day < 1 || day > new Date(year, month, 0).getDate()) return null;
  if (h !== undefined && (Number(h) > 23 || Number(min) > 59 || Number(sec) > 59
    || (zone !== 'Z' && (Number(zone.slice(1, 3)) > 23 || Number(zone.slice(4)) > 59)))) return null;
  const dateOnly = h === undefined;
  const date = dateOnly ? new Date(year, month - 1, day) : new Date(value);
  return Number.isFinite(date.getTime()) ? { date, dateOnly } : null;
}

export function readValue(key: Key, value: unknown): Metadata[Key] | undefined {
  if (key === 'flagged') return typeof value === 'boolean' ? value : undefined;
  if (key === 'labels') {
    if (!Array.isArray(value) || !value.every(v => typeof v === 'string' && /^[a-zA-Z0-9_-]+$/.test(v))) return undefined;
    return [...new Set(value as string[])];
  }
  if (typeof value !== 'string' || !parseDate(value)) return undefined;
  if (key !== 'created' && key !== 'due' && !value.includes('T')) return undefined;
  return value;
}

export function parseTasks(text: string, prefixes: readonly string[] = ['TASK']): Task[] {
  const tree = markdown.parse(text);
  const excluded: { from: number; to: number }[] = [];
  const fm = /^(?:\uFEFF)?---\r?\n[\s\S]*?\r?\n(?:---|\.\.\.)(?:\r?\n|$)/.exec(text);
  if (fm) excluded.push({ from: 0, to: fm[0].length });
  tree.iterate({ enter(n) {
    if (['InlineCode', 'FencedCode', 'CodeBlock', 'HTMLBlock'].includes(n.name)) excluded.push({ from: n.from, to: n.to });
  } });
  const tasks: Task[] = [];
  tree.iterate({ enter(ref) {
    if (ref.name !== 'ListItem' || excluded.some(r => ref.from >= r.from && ref.from < r.to)) return;
    const node = ref.node;
    const from = text.lastIndexOf('\n', node.from - 1) + 1;
    const end = text.indexOf('\n', from);
    const to = end < 0 ? text.length : (text[end - 1] === '\r' ? end - 1 : end);
    const raw = text.slice(from, to);
    const match = checklist.exec(raw);
    if (!match || !isTaskId(match[3], prefixes)) return;
    const [, indent, marker, id] = match;
    const markerFrom = from + raw.indexOf('[') + 1;
    const idFrom = from + raw.indexOf(id, markerFrom - from + 2);
    const status = ({ ' ': 'TODO', '/': 'WIP', x: 'DONE', X: 'DONE', '-': 'CANCELLED' } as Record<string, Status>)[marker] ?? null;
    const fields: Task['fields'] = [], diagnostics: string[] = [];
    const metadata: Metadata = {};
    const seen = new Set<string>();
    let invalid = status === null;
    if (!status) diagnostics.push(`未対応の状態: [${marker}]`);
    const pattern = /\[([a-zA-Z][\w-]*)\s*(::|:)\s*([^\]\r\n]*)\]/g;
    pattern.lastIndex = idFrom - from + id.length;
    for (const field of raw.matchAll(pattern)) {
      const start = from + field.index;
      if (excluded.some(r => start >= r.from && start < r.to)
        || /(?:^|[^\\])(?:\\\\)*\\$/.test(raw.slice(0, field.index))
        || raw[field.index + field[0].length] === '(') continue;
      const key = field[1] as Key;
      if (!keys.includes(key) || (key !== 'due' && field[2] !== '::')) {
        diagnostics.push(`未対応の属性: ${field[1]}`);
        continue;
      }
      if (seen.has(key)) { invalid = true; diagnostics.push(`属性の重複: ${key}`); }
      seen.add(key);
      const rawValue = field[3].trim();
      const value = readValue(key, key === 'flagged' ? ({ true: true, false: false } as Record<string, boolean>)[rawValue]
        : key === 'labels' ? (rawValue ? rawValue.split(',').map(s => s.trim()) : []) : rawValue);
      if (value === undefined) { invalid = true; diagnostics.push(`不正な属性: ${key}`); continue; }
      Object.assign(metadata, { [key]: value });
      fields.push({ key, from: start, to: start + field[0].length });
    }
    let title = raw.slice(idFrom - from + id.length).trim();
    for (const field of [...fields].reverse()) title = title.replace(text.slice(field.from, field.to), '').trim();
    let blockTo = node.to;
    if (text.slice(blockTo, blockTo + 2) === '\r\n') blockTo += 2;
    else if (text[blockTo] === '\n') blockTo++;
    const block = text.slice(from, blockTo);
    let unfinishedChild = false;
    const cursor = node.cursor();
    cursor.iterate(n => {
      if (n.name !== 'ListItem' || n.from === node.from || n.from < node.from || n.to > node.to) return;
      const line = text.slice(n.from, text.indexOf('\n', n.from) < 0 ? text.length : text.indexOf('\n', n.from));
      const child = /^\s*(?:[-+*]|\d+[.)])\s+\[([^\]])\]/.exec(line);
      if (child && !['x', 'X', '-'].includes(child[1])) unfinishedChild = true;
    });
    const unsafe = block.split(/\r?\n/).slice(1).some(line => line.trim() !== '' && !/^\s/.test(line));
    tasks.push({ id, title, status, raw, from, to, markerFrom, idFrom, blockFrom: from, blockTo, block,
      topLevel: indent === '' && node.parent?.parent?.name === 'Document', unsafe, unfinishedChild,
      metadata, fields, invalid, diagnostics });
  } });
  return tasks;
}

export function applyChanges(text: string, changes: Change[]): string {
  let boundary = text.length;
  for (const change of [...changes].sort((a, b) => b.from - a.from || b.to - a.to)) {
    if (change.from < 0 || change.to < change.from || change.to > boundary) throw new Error('変更範囲が重複または不正です');
    text = text.slice(0, change.from) + change.text + text.slice(change.to);
    boundary = change.from;
  }
  return text;
}

export function inlineChanges(task: Task, patch: Patch, status?: Status): Change[] {
  if (task.invalid) throw new Error(`${task.id}: 不正な属性または状態を先に修正してください`);
  const changes: Change[] = [];
  if (status && task.status !== status) changes.push({ from: task.markerFrom, to: task.markerFrom + 1, text: markers[status] });
  const additions: string[] = [];
  for (const key of keys) {
    if (!Object.hasOwn(patch, key)) continue;
    const value = patch[key];
    if (value !== undefined && readValue(key, value) === undefined) throw new Error(`不正な属性: ${key}`);
    const field = task.fields.find(f => f.key === key);
    const encoded = value === undefined ? '' : key === 'due' ? `[due:${value}]`
      : `[${key}:: ${Array.isArray(value) ? value.join(', ') : value}]`;
    if (field) {
      const from = !encoded && task.raw[field.from - task.from - 1] === ' ' ? field.from - 1 : field.from;
      changes.push({ from, to: field.to, text: encoded });
    } else if (encoded) additions.push(encoded);
  }
  if (additions.length) changes.push({ from: task.to, to: task.to, text: ` ${additions.join(' ')}` });
  return changes;
}

export function transition(from: string, to: Status, metadata: Metadata, now: string): Patch {
  if (from === to) return {};
  if (to === 'TODO') return { started: undefined, completed: undefined, cancelled: undefined };
  if (to === 'WIP') return { ...(!metadata.started ? { started: now } : {}), completed: undefined, cancelled: undefined };
  if (to === 'DONE') return { completed: now, cancelled: undefined };
  return { completed: undefined, cancelled: now };
}

export function nextStatus(status: string): Status {
  return status === 'TODO' ? 'WIP' : status === 'WIP' ? 'DONE' : 'TODO';
}

export function archiveCandidates(text: string, parsed?: Task[]): { candidates: Task[]; skipped: string[] } {
  const tasks = parsed ?? parseTasks(text), candidates: Task[] = [], skipped: string[] = [];
  const counts = new Map<string, number>();
  tasks.forEach(t => counts.set(t.id, (counts.get(t.id) ?? 0) + 1));
  for (const task of tasks.filter(t => t.topLevel && t.status === 'DONE')) {
    const reason = counts.get(task.id)! > 1 ? 'ID重複' : task.unfinishedChild ? '未完了の子タスク'
      : task.unsafe ? '曖昧な継続行' : '';
    if (reason) skipped.push(`${task.id}: ${reason}`);
    else candidates.push(task);
  }
  return { candidates, skipped };
}

export function dateDisplay(metadata: Metadata, status: Status, now: Date, showCompleted = false) {
  const result: { elapsed?: string; due?: { text: string; tone: string; absolute: string } } = {};
  const terminal = status === 'DONE' || status === 'CANCELLED';
  if (terminal && !showCompleted) return result;
  const age = status === 'WIP' && metadata.started ? metadata.started : metadata.created;
  if (age) {
    const parsed = parseDate(age);
    if (parsed) result.elapsed = `${status === 'WIP' && metadata.started ? '着手' : '経過'}${dayNumber(now) - dayNumber(parsed.date)}日`;
  }
  if (metadata.due) {
    const parsed = parseDate(metadata.due);
    if (parsed) {
      const days = dayNumber(parsed.date) - dayNumber(now);
      const overdue = !terminal && (parsed.dateOnly ? days < 0 : parsed.date.getTime() < now.getTime());
      result.due = { text: overdue ? (days < 0 ? `${-days}日超過` : '期限超過')
        : days === 0 ? '今日' : days === 1 ? '明日' : days < 0 ? `${-days}日前` : `${days}日後`,
      tone: terminal ? 'neutral' : overdue ? 'overdue' : days <= 1 ? 'soon' : days <= 3 ? 'warning' : 'neutral',
      absolute: metadata.due };
    }
  }
  return result;
}

export function relativePath(value: string, file: boolean): string {
  const normalized = value.trim().replace(/\\/g, '/').replace(file ? /$^/ : /\/+$/, '');
  if (!normalized || /[<>:"|?*\x00-\x1f]/.test(normalized) || normalized.startsWith('/')
    || normalized.split('/').some(p => !p || p === '.' || p === '..' || /[. ]$/.test(p)
      || /^\.(?:obsidian|git)$/i.test(p) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p))
    || (file && !/\.md$/i.test(normalized))) throw new Error('Vault相対の有効なパスを指定してください');
  return normalized;
}

export function validatePaths(inbox: string, directory: string, archive: string) {
  const inboxPath = relativePath(inbox, true), tasksDirectory = relativePath(directory, false), archivePath = relativePath(archive, true);
  const a = inboxPath.toLowerCase(), b = archivePath.toLowerCase(), folder = `${tasksDirectory.toLowerCase()}/`;
  if (a === b || a.startsWith(folder) || b.startsWith(folder) || a === tasksDirectory.toLowerCase() || b === tasksDirectory.toLowerCase()) {
    throw new Error('Inbox・Done・Tasksは異なる保存先にしてください（InboxとDoneはTasksの外）');
  }
  return { inboxPath, tasksDirectory, archivePath };
}

export function nextId(ids: Iterable<string>, prefix = 'TASK'): string {
  let maximum = 0n;
  if (!validPrefix(prefix)) throw new Error('不正なID接頭辞です');
  for (const id of ids) if (isTaskId(id.toLowerCase(), [prefix.toLowerCase()])) {
    const number = BigInt(id.slice(id.lastIndexOf('-') + 1));
    if (number > maximum) maximum = number;
  }
  return `${prefix}-${maximum + 1n}`;
}

export function assignIdChange(text: string, offset: number, id: string, created: string, prefixes: readonly string[] = ['TASK']): Change {
  const from = text.lastIndexOf('\n', offset - 1) + 1;
  const newline = text.indexOf('\n', from);
  const to = newline < 0 ? text.length : text[newline - 1] === '\r' ? newline - 1 : newline;
  const raw = text.slice(from, to);
  if (!/^\s*(?:[-+*]|\d+[.)])\s+\[[^\]]\]\s+/.test(raw) || parseTasks(text, prefixes).some(task => task.from === from)) throw new Error('IDなしのチェックリスト行を選択してください');
  const assigned = raw.replace(/^(\s*(?:[-+*]|\d+[.)])\s+\[[^\]]\]\s+)/, (_, start: string) => `${start}${id} `);
  const candidate = text.slice(0, from) + assigned + text.slice(to);
  const task = parseTasks(candidate, prefixes).find(t => t.from === from && t.id === id);
  if (!task || task.invalid) throw new Error('コードやFrontmatter内の行・不正な属性にはIDを付与できません');
  return { from, to, text: assigned + (task.metadata.created ? '' : ` [created:: ${created}]`) };
}
