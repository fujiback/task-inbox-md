import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTasks } from '../../src/core/tasks.ts';
import { TaskService } from '../../src/core/service.ts';
import { MemoryDocument, MemoryIO } from '../support.ts';
import { traces } from './traces.ts';

const paths = { inboxPath: 'Inbox.md', tasksDirectory: 'Tasks', archivePath: 'Done.md' };
const version = (text: string) => !parseTasks(text).length ? -1 : text.includes('v1') ? 1 : 0;

test('Quint archive traces drive real writes, failure injection, restarts, edits and Undo', async () => {
  const covered = new Set<string>(); let steps = 0;
  for (const { file, states } of await traces('archive')) {
    const io = new MemoryIO(), doc = new MemoryDocument('- [x] TASK-1 v0\n');
    let service = new TaskService(io, paths);
    let failCleanup = false;
    const save = io.saveJournal.bind(io);
    io.saveJournal = async records => { if (failCleanup && !records.length) throw new Error('injected cleanup failure'); await save(records); };
    for (const state of states.slice(1)) {
      const op = String(state.op); covered.add(op);
      if (op === 'restart') service = new TaskService(io, paths, structuredClone(io.records));
      else if (op === 'edit') doc.text = doc.text.replace(/v([01])/, (_, v) => `v${1 - Number(v)}`);
      else if (op === 'undo') { if (version(doc.text) === -1) doc.text = io.files.get('Done.md') ?? ''; }
      else if (op === 'foreignDuplicate') io.files.set('Done.md', doc.text);
      else {
        io.failWrite = op === 'failDestination'; doc.failChange = op === 'failSource';
        failCleanup = op === 'failCleanup';
        try { await service.archive(doc); }
        catch (error) { assert.match(String(error), /injected/); }
        finally { io.failWrite = false; doc.failChange = false; failCleanup = false; }
      }
      const prefix = `${file}: step ${++steps} op ${op}`;
      assert.equal(version(doc.text), state.source, `${prefix} source`);
      assert.equal(version(io.files.get('Done.md') ?? ''), state.destination, `${prefix} destination`);
      assert.equal(io.records.length ? version(io.records[0].block) : -1, state.journal, `${prefix} journal`);
      assert.equal(io.records[0]?.phase ?? 'none', state.phase, `${prefix} phase`);
      assert.equal(parseTasks(io.files.get('Done.md') ?? '').length, Number(state.destination) < 0 ? 0 : 1, `${prefix} duplicate count`);
      assert.ok(doc.text || io.files.get('Done.md'), `${prefix} no data loss`);
    }
  }
  assert.equal(covered.size, 8); assert.equal(steps, 3000);
});
