import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTasks } from '../../src/core/tasks.ts';
import type { Status } from '../../src/core/tasks.ts';
import { TaskService } from '../../src/core/service.ts';
import { MemoryDocument, MemoryIO } from '../support.ts';
import { traces } from './traces.ts';

test('Quint lifecycle traces drive the actual task service and Markdown after every transition', async () => {
  const covered = new Set<string>(); let steps = 0;
  for (const { file, states } of await traces('lifecycle')) {
    const io = new MemoryIO(), doc = new MemoryDocument('- [ ] TASK-1 v0 [created:: 2026-12-01] [custom:: keep]\n');
    const service = new TaskService(io, { inboxPath: 'Inbox.md', tasksDirectory: 'Tasks', archivePath: 'Done.md' });
    for (const state of states.slice(1)) {
      const before = parseTasks(doc.text)[0].status;
      service.clock = () => new Date(Number(state.clock) * 1000).toISOString();
      await service.setStatus(await service.capture(doc, 'TASK-1'), state.target as Status);
      const actual = parseTasks(doc.text)[0];
      assert.equal(actual.status, state.status, `${file}: status`);
      for (const key of ['started', 'completed', 'cancelled'] as const) {
        assert.equal(actual.metadata[key], Number(state[key]) < 0 ? undefined : new Date(Number(state[key]) * 1000).toISOString(), `${file}: ${state.clock} ${key}`);
      }
      assert.equal(actual.metadata.created, '2026-12-01'); assert.match(doc.text, /\[custom:: keep\]/);
      assert.equal(io.files.size, 0); covered.add(`${before}->${actual.status}`); steps++;
    }
  }
  assert.equal(covered.size, 16); assert.equal(steps, 3000);
});
