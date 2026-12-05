import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TaskService } from '../src/core/service.ts';
import { MemoryDocument, MemoryIO } from './support.ts';

const path = 'Tasks/TASK-1 件名.md';
const setup = () => {
  const io = new MemoryIO(), doc = new MemoryDocument('- [ ] TASK-1 件名 [created:: 2026-12-01]\n');
  return { io, doc, service: new TaskService(io, { inboxPath: 'Inbox.md', tasksDirectory: 'Tasks', archivePath: 'Done.md' }) };
};

test('creates an empty detail and retains the filename title', async () => {
  const { io, doc, service } = setup();
  assert.equal(await service.open(await service.capture(doc, 'TASK-1')), path);
  assert.match(io.files.get(path)!, /^---\nid: TASK-1\ncreated: 2026-12-01\n---\n$/);
});

test('saves only the body, preserving the latest properties verbatim and the original line endings', async () => {
  const { io, service } = setup();
  const properties = '---\r\nid: TASK-1\r\n# keep\r\nextra: [a, b]\r\n---\r\n';
  io.files.set(path, `${properties}既存\r\n`);
  await service.writeDetailBody(path, 'TASK-1', '既存\n', '新しい本文\n- [ ] 子\n');
  assert.equal(io.files.get(path), `${properties}新しい本文\r\n- [ ] 子\r\n`);
});

test('rejects stale bodies and detached or open source notes without overwriting them', async () => {
  const { io, service } = setup();
  const latest = '---\nid: TASK-1\n---\n他で編集';
  io.files.set(path, latest);
  await assert.rejects(service.writeDetailBody(path, 'TASK-1', '', '手元の入力'), /本文が変更/);
  await assert.rejects(service.writeDetailBody(path, 'TASK-2', '他で編集', '手元の入力'), /id/);
  io.opened.add(path);
  await assert.rejects(service.writeDetailBody(path, 'TASK-1', '他で編集', '手元の入力'), /閉じて/);
  assert.equal(io.files.get(path), latest);
});
