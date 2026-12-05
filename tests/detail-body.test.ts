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

test('rejects stale bodies and detached source notes without overwriting them', async () => {
  const { io, service } = setup();
  const latest = '---\nid: TASK-1\n---\n他で編集';
  io.files.set(path, latest);
  await assert.rejects(service.writeDetailBody(path, 'TASK-1', '', '手元の入力'), /本文が変更/);
  await assert.rejects(service.writeDetailBody(path, 'TASK-2', '他で編集', '手元の入力'), /id/);
  assert.equal(io.files.get(path), latest);
});

test('updates an open editor only if its body matches, preserving current properties', async () => {
  const { io, service } = setup();
  io.files.set(path, '---\nid: TASK-1\ncustom: keep\n---\n古い本文');
  io.opened.add(path);
  await service.writeDetailBody(path, 'TASK-1', '古い本文', '変更した本文');
  assert.equal(io.files.get(path), '---\nid: TASK-1\ncustom: keep\n---\n変更した本文');
  await assert.rejects(service.writeDetailBody(path, 'TASK-1', '古い本文', '衝突'), /本文が変更/);
  assert.match(io.files.get(path)!, /変更した本文$/);
});

test('updates the file when only a reading pane is open', async () => {
  const { io, service } = setup();
  const reader = io as typeof io & { isEditing(path: string): boolean };
  reader.isEditing = () => false;
  io.files.set(path, '---\nid: TASK-1\n---\n元');
  io.opened.add(path);
  await service.writeDetailBody(path, 'TASK-1', '元', '本文');
  assert.equal(io.files.get(path), '---\nid: TASK-1\n---\n本文');
});
