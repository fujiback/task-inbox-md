import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TaskService } from '../src/core/service.ts';
import { frontmatter, updateFrontmatter } from '../src/core/frontmatter.ts';
import { parseTasks } from '../src/core/tasks.ts';
import { MemoryIO, MemoryDocument } from './support.ts';

const paths = { inboxPath: 'Inbox.md', tasksDirectory: 'Tasks', archivePath: 'Done.md' };
function setup(text = '- [ ] TASK-1 title [created:: 2026-12-01] [due:2026-12-22] [custom:: keep]\n') {
  const io = new MemoryIO(), doc = new MemoryDocument(text);
  const service = new TaskService(io, paths, [], () => '2026-12-05T00:00:00Z');
  return { io, doc, service };
}

test('YAML edits preserve unknown attributes, comments and body and reject duplicate keys', () => {
  const text = '---\r\nid: TASK-1\r\n# keep comment\r\nextra: {nested: [a, b]}\r\ndue: 2026-12-01\r\n---\r\n\r\n# Body\r\n';
  const result = updateFrontmatter(text, 'TASK-1', { due: '2026-12-22', flagged: true });
  assert.match(result, /# keep comment/); assert.match(result, /extra: \{ nested: \[ a, b \] \}/);
  assert.ok(result.endsWith('---\r\n\r\n# Body\r\n'));
  assert.equal(frontmatter(result).metadata.flagged, true);
  assert.throws(() => updateFrontmatter('---\nid: TASK-1\ndue: a\ndue: b\n---\n', 'TASK-1', { due: undefined }));
});

test('materialization migrates all known attributes and leaves unknown content', async () => {
  const { io, doc, service } = setup();
  const snapshot = await service.capture(doc, 'TASK-1');
  assert.equal(await service.open(snapshot), 'Tasks/TASK-1 title custom keep.md');
  assert.equal(doc.text, '- [ ] TASK-1 title [custom:: keep]\n');
  const content = io.files.get('Tasks/TASK-1 title custom keep.md')!;
  assert.equal(frontmatter(content).metadata.created, '2026-12-01');
  const again = await service.capture(doc, 'TASK-1');
  assert.equal(await service.open(again), 'Tasks/TASK-1 title custom keep.md');
  assert.equal(io.files.size, 1);
});

test('failed creation preserves inline data; concurrent edits after creation preserve both copies', async () => {
  const { io, doc, service } = setup(); const before = doc.text;
  const snapshot = await service.capture(doc, 'TASK-1');
  io.failWrite = true; await assert.rejects(service.open(snapshot)); assert.equal(doc.text, before);
  io.failWrite = false; io.afterWrite = () => { doc.text += 'unrelated\n'; doc.text = doc.text.replace('title', 'edited'); };
  await service.open(snapshot);
  assert.match(doc.text, /\[created:: 2026-12-01\]/);
  assert.ok(io.files.has('Tasks/TASK-1 title custom keep.md')); assert.ok(io.notices.length);
});

test('detail names keep useful text, sanitize unsafe characters and reuse legacy notes', async () => {
  const { doc, service } = setup('- [ ] TASK-1 日本語 / 作業: 確認?\n');
  assert.equal(await service.open(await service.capture(doc, 'TASK-1')), 'Tasks/TASK-1 日本語 作業 確認.md');
  const legacy = setup('- [ ] TASK-2 今の名前\n');
  legacy.io.files.set('Tasks/TASK-2.md', '---\nid: TASK-2\n---\n');
  assert.equal(await legacy.service.open(await legacy.service.capture(legacy.doc, 'TASK-2')), 'Tasks/TASK-2.md');
  assert.equal(legacy.io.files.size, 1);
  const long = setup(`- [ ] TASK-3 ${'あ'.repeat(200)}\n`);
  const path = await long.service.open(await long.service.capture(long.doc, 'TASK-3'));
  assert.ok(Buffer.byteLength(path.split('/').at(-1)!, 'utf8') <= 180);
  const empty = setup('- [ ] TASK-4 ???\n');
  assert.equal(await empty.service.open(await empty.service.capture(empty.doc, 'TASK-4')), 'Tasks/TASK-4.md');
});

test('historical and current prefixes work in details and archive', async () => {
  const { io, doc, service } = setup('- [x] 仕事-1 完了\n- [ ] TASK-2 旧タスク\n');
  service.prefixes = ['TASK', '仕事'];
  assert.equal(await service.open(await service.capture(doc, '仕事-1')), 'Tasks/仕事-1 完了.md');
  assert.equal((await service.capture(doc, '仕事-1')).detail?.path, 'Tasks/仕事-1 完了.md');
  assert.equal((await service.archive(doc)).moved, 1);
  assert.match(io.files.get('Done.md')!, /仕事-1/);
  assert.match(doc.text, /TASK-2/);
});

test('metadata context follows row movement and rejects stale values, duplicate IDs and external conflicts', async () => {
  const { io, doc, service } = setup();
  const snapshot = await service.capture(doc, 'TASK-1'); doc.text = '# Moved\n' + doc.text;
  await service.edit(snapshot, { flagged: true }); assert.equal(parseTasks(doc.text)[0].metadata.flagged, true);
  await assert.rejects(service.edit(snapshot, { due: undefined }), /変更/);
  doc.text += doc.text; await assert.rejects(service.capture(doc, 'TASK-1'), /重複/);
  doc.text = '- [ ] TASK-1 title [due:2026-12-01]\n';
  io.files.set('Tasks/TASK-1.md', '---\nid: TASK-1\ndue: 2026-12-22\n---\n');
  await assert.rejects(service.edit(await service.capture(doc, 'TASK-1'), { due: undefined }), /競合|重複/);
});

test('external state failure conditionally restores metadata without losing unrelated changes', async () => {
  const { io, doc, service } = setup('- [ ] TASK-1 title\n');
  io.files.set('Tasks/TASK-1.md', '---\nid: TASK-1\ncreated: 2026-12-01\n---\nBody');
  const snapshot = await service.capture(doc, 'TASK-1'); doc.failChange = true;
  io.afterWrite = () => { io.files.set('Tasks/TASK-1.md', io.files.get('Tasks/TASK-1.md')!.replace('Body', 'Edited body')); };
  await assert.rejects(service.setStatus(snapshot, 'WIP'));
  const content = io.files.get('Tasks/TASK-1.md')!;
  assert.equal(frontmatter(content).metadata.started, undefined); assert.match(content, /Edited body/);
  assert.equal(parseTasks(doc.text)[0].status, 'TODO');
});

test('external notes open in another pane are not overwritten', async () => {
  const { io, doc, service } = setup('- [ ] TASK-1 title\n');
  io.files.set('Tasks/TASK-1.md', '---\nid: TASK-1\n---\n'); io.opened.add('Tasks/TASK-1.md');
  await assert.rejects(service.edit(await service.capture(doc, 'TASK-1'), { flagged: true }), /閉じ/);
});

test('archive writes first, retains order and unknown metadata, and does nothing for zero candidates', async () => {
  const { io, doc, service } = setup('# Inbox\n- [x] TASK-1 title [custom:: keep]\n  - child\n- [ ] TASK-2 stay\n');
  io.files.set('Done.md', '# Done\n');
  const result = await service.archive(doc);
  assert.equal(result.moved, 1); assert.match(io.files.get('Done.md')!, /# Done\n- \[x\] TASK-1 title \[custom:: keep\]\n  - child\n/);
  assert.equal(doc.text, '# Inbox\n- [ ] TASK-2 stay\n'); assert.equal(io.records.length, 0);
  const empty = setup('- [ ] TASK-1 not done\n'); await empty.service.archive(empty.doc); assert.equal(empty.io.files.size, 0);
});

test('archive source failure survives restart and retries without appending twice', async () => {
  const { io, doc, service } = setup('- [x] TASK-1 title\n'); doc.failChange = true;
  await assert.rejects(service.archive(doc)); assert.match(doc.text, /TASK-1/); assert.ok(io.records.length);
  doc.failChange = false;
  const resumed = new TaskService(io, paths, structuredClone(io.records));
  await resumed.archive(doc);
  assert.equal(doc.text, ''); assert.equal(parseTasks(io.files.get('Done.md')!).length, 1);
  assert.equal(io.records.length, 0);
});

test('archive destination failure, foreign duplicate and concurrent source edits never delete source', async () => {
  const { io, doc, service } = setup('- [x] TASK-1 title\n'); io.failWrite = true;
  await assert.rejects(service.archive(doc)); assert.match(doc.text, /TASK-1/);
  io.failWrite = false; io.files.set('Done.md', doc.text); io.records = []; service.journal = [];
  assert.equal((await service.archive(doc)).moved, 0); assert.match(doc.text, /TASK-1/);
  io.files.delete('Done.md'); io.afterWrite = () => { doc.text = doc.text.replace('[x]', '[ ]'); };
  assert.equal((await service.archive(doc)).moved, 0); assert.match(doc.text, /\[ \]/);
});

test('undo after successful archive cannot silently remove the resurrected task', async () => {
  const { io, doc, service } = setup('- [X] TASK-1 title\n'); const before = doc.text;
  await service.archive(doc); doc.text = before;
  assert.equal((await service.archive(doc)).moved, 0); assert.equal(doc.text, before);
  io.opened.add('Done.md'); await assert.rejects(service.archive(doc), /閉じ/);
});

test('prepared journal does not authorize deletion of independently copied duplicate', async () => {
  const { io, doc, service } = setup('- [x] TASK-1 title\n'); io.failWrite = true;
  await assert.rejects(service.archive(doc));
  io.failWrite = false; io.files.set('Done.md', doc.text);
  const before = doc.text;
  assert.equal((await new TaskService(io, paths, io.records).archive(doc)).moved, 0);
  assert.equal(doc.text, before);
});

test('failed journal cleanup after source deletion cannot delete Undo resurrection on retry', async () => {
  const { io, doc, service } = setup('- [x] TASK-1 title\n'); const before = doc.text;
  const save = io.saveJournal.bind(io);
  io.saveJournal = async records => { if (!records.length) throw new Error('journal cleanup failure'); await save(records); };
  await assert.rejects(service.archive(doc), /journal cleanup failure/);
  assert.equal(doc.text, '');
  doc.text = before; io.saveJournal = save;
  assert.equal((await new TaskService(io, paths, io.records).archive(doc)).moved, 0);
  assert.equal(doc.text, before);
});

test('metadata-only external update revalidates source after asynchronous detail resolution', async () => {
  const { io, doc, service } = setup('- [ ] TASK-1 title\n');
  io.files.set('Tasks/TASK-1.md', '---\nid: TASK-1\n---\n');
  const snapshot = await service.capture(doc, 'TASK-1'), before = io.files.get('Tasks/TASK-1.md');
  const read = io.read.bind(io);
  io.read = async path => { const content = await read(path); if (path === 'Tasks/TASK-1.md') doc.text = '- [ ] TASK-2 replacement\n'; return content; };
  await assert.rejects(service.edit(snapshot, { flagged: true }));
  assert.equal(io.files.get('Tasks/TASK-1.md'), before);
});

test('materialization fixes its Tasks directory at operation start and rejects stale settings contexts', async () => {
  const { io, doc, service } = setup();
  io.files.set('Tasks/Other.md', '# Unrelated\n');
  const snapshot = await service.capture(doc, 'TASK-1'), read = io.read.bind(io);
  io.read = async path => { const content = await read(path); if (path === 'Tasks/Other.md') service.paths = { ...paths, tasksDirectory: 'Changed' }; return content; };
  await service.open(snapshot);
  assert.ok(io.files.has('Tasks/TASK-1 title custom keep.md')); assert.ok(!io.files.has('Changed/TASK-1 title custom keep.md'));
  const stale = await service.capture(doc, 'TASK-1'); service.paths = { ...paths, tasksDirectory: 'Elsewhere' };
  await assert.rejects(service.edit(stale, { flagged: true }), /設定/);
});
