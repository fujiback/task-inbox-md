import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detailBody } from '../../src/core/frontmatter.ts';
import { TaskService } from '../../src/core/service.ts';
import { MemoryIO } from '../support.ts';
import { traces } from './traces.ts';

class PaneIO extends MemoryIO {
  buffer = '';
  async processOpen(_path: string, update: (text: string) => string) {
    this.buffer = update(this.buffer);
    return this.buffer;
  }
}

test('Quint traces exercise saves against the open editor buffer and the closed file', async () => {
  const path = 'Tasks/TASK-1.md', header = '---\nid: TASK-1\nextra: keep\n---\n';
  const body = (version: unknown) => `本文 ${version}\n`;
  const coverage = new Set<string>();
  for (const { file, states } of await traces('detail_panes')) {
    const io = new PaneIO(); io.files.set(path, header + body(0));
    const service = new TaskService(io, { inboxPath: 'Inbox.md', tasksDirectory: 'Tasks', archivePath: 'Done.md' });
    let base = body(0);
    for (const state of states.slice(1)) {
      const open = io.opened.has(path), op = state.operation;
      const current = () => open ? io.buffer : io.files.get(path)!;
      if (op === 'open' && !open) { io.buffer = io.files.get(path)!; io.opened.add(path); }
      else if (op === 'pane-edit' && open) io.buffer = header + body(state.pane);
      else if (op === 'external' && !open) io.files.set(path, header + body(state.disk));
      else if (op === 'flush' && open) io.files.set(path, io.buffer);
      else if (op === 'close' && open) { io.files.set(path, io.buffer); io.opened.delete(path); }
      else if (op === 'observe') base = detailBody(current(), 'TASK-1');
      else if (op === 'inline-save') {
        const next = body(Number(open ? state.oldPane : state.oldDisk) + 1);
        const result = service.writeDetailBody(path, 'TASK-1', base, next);
        if (state.saved) { await result; base = next; coverage.add(open ? 'open-save' : 'closed-save'); }
        else { await assert.rejects(result, /本文が変更/, file); coverage.add(open ? 'open-conflict' : 'closed-conflict'); }
      }
      assert.equal(detailBody(io.files.get(path)!, 'TASK-1'), body(state.disk), `${file}: disk ${op}`);
      if (state.paneOpen) assert.equal(detailBody(io.buffer, 'TASK-1'), body(state.pane), `${file}: pane ${op}`);
      assert.equal(base, body(state.base), `${file}: base ${op}`);
      assert.match(io.files.get(path)!, /extra: keep/);
    }
  }
  assert.deepEqual([...coverage].sort(), ['closed-conflict', 'closed-save', 'open-conflict', 'open-save']);
});
