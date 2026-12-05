import { applyChanges } from '../src/core/tasks.ts';
import type { Change } from '../src/core/tasks.ts';
import type { TaskIO, Journal, TaskDocument } from '../src/core/service.ts';

export class MemoryIO implements TaskIO {
  files = new Map<string, string>();
  opened = new Set<string>();
  records: Journal[] = [];
  notices: string[] = [];
  failWrite = false;
  afterWrite: (() => void) | undefined;
  async read(path: string) { return this.files.get(path) ?? null; }
  list(directory: string) { return [...this.files.keys()].filter(p => p.startsWith(`${directory}/`)); }
  isOpen(path: string) { return this.opened.has(path); }
  async create(path: string, text: string) {
    if (this.failWrite) throw new Error('injected write failure');
    if (this.files.has(path)) throw new Error('File exists');
    this.files.set(path, text); this.afterWrite?.();
  }
  async process(path: string, update: (text: string) => string) {
    if (this.failWrite) throw new Error('injected write failure');
    const current = this.files.get(path);
    if (current === undefined) throw new Error('Missing file');
    const changed = update(current); this.files.set(path, changed); this.afterWrite?.(); return changed;
  }
  async processOpen(path: string, update: (text: string) => string) { return this.process(path, update); }
  async saveJournal(records: Journal[]) { this.records = structuredClone(records); }
  notice(message: string) { this.notices.push(message); }
}

export class MemoryDocument implements TaskDocument {
  path = 'Inbox.md';
  text: string;
  failChange = false;
  history: string[] = [];
  constructor(text: string) { this.text = text; }
  read() { return this.text; }
  change(changes: Change[]) {
    if (this.failChange) throw new Error('injected source failure');
    this.history.push(this.text); this.text = applyChanges(this.text, changes);
  }
}
