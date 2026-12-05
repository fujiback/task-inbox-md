import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseTasks, applyChanges, inlineChanges, transition, nextStatus, archiveCandidates,
  parseDate, dateDisplay, validatePaths, nextId, assignIdChange, validPrefix,
} from '../src/core/tasks.ts';

test('configured and historical prefixes are recognized and numbered separately', () => {
  const prefixes = ['TASK', '仕事', 'A+B'];
  const text = '- [ ] TASK-2 old\n- [ ] 仕事-3 日本語\n- [ ] A+B-9 特殊文字\n- [ ] OTHER-1 普通の行\n';
  assert.deepEqual(parseTasks(text, prefixes).map(t => t.id), ['TASK-2', '仕事-3', 'A+B-9']);
  assert.equal(nextId(['TASK-100', '仕事-3', '仕事-9'], '仕事'), '仕事-10');
  assert.equal(nextId(['A+B-5'], 'A+B'), 'A+B-6');
  assert.equal(nextId(['TASK-100'], 'task'), 'task-101');
  assert.ok(validPrefix('仕事') && validPrefix('A+B'));
  assert.ok(!validPrefix('') && !validPrefix('a b') && !validPrefix('a/b') && !validPrefix('.hidden') && !validPrefix('a`b'));
  assert.throws(() => assignIdChange(text, text.indexOf('仕事-3'), '仕事-10', '2026-12-05', prefixes));
});

test('syntax tree excludes fences, frontmatter, code spans and non-ID tasks', () => {
  const source = '---\nexample:\n  - [ ] TASK-90 fake\n---\n# Inbox\n\n'
    + '- [ ] TASK-1 title `a [due:bad]` [due:: 2026-12-22] [custom:: keep]\n'
    + '- [/] TASK-2 調査\n- [X] TASK-3 完了\n- [-] TASK-4 中止\n- [?] TASK-5 unknown\n'
    + '- [ ] ordinary\n```md\n- [ ] TASK-99 fake\n```\n';
  const tasks = parseTasks(source);
  assert.deepEqual(tasks.map(t => [t.id, t.status]), [
    ['TASK-1', 'TODO'], ['TASK-2', 'WIP'], ['TASK-3', 'DONE'],
    ['TASK-4', 'CANCELLED'], ['TASK-5', null],
  ]);
  assert.equal(tasks[0].metadata.due, '2026-12-22');
  assert.match(tasks[0].title, /`a \[due:bad\]`/);
  assert.ok(tasks[0].diagnostics.some(d => d.includes('custom')));
});

test('inline edits retain text, unknown attributes, CRLF, indentation and unrelated values', () => {
  const source = '  - [ ] TASK-12 Title [created:: 2026-12-01] [custom:: foo] [due:: 2026-12-22]\r\n';
  const task = parseTasks(source)[0];
  const changed = applyChanges(source, inlineChanges(task, { due: '2026-12-25', flagged: true }, 'WIP'));
  assert.equal(changed, '  - [/] TASK-12 Title [created:: 2026-12-01] [custom:: foo] [due:2026-12-25] [flagged:: true]\r\n');
  assert.equal(applyChanges(changed, inlineChanges(parseTasks(changed)[0], { due: undefined })),
    '  - [/] TASK-12 Title [created:: 2026-12-01] [custom:: foo] [flagged:: true]\r\n');
});

test('invalid values and duplicate metadata are retained and diagnosed', () => {
  const task = parseTasks('- [ ] TASK-1 T [due:2026-02-30] [flagged:: yes] [labels:: a, a, b]')[0];
  assert.equal(task.metadata.due, undefined);
  assert.equal(task.metadata.flagged, undefined);
  assert.deepEqual(task.metadata.labels, ['a', 'b']);
  assert.ok(task.invalid);
  assert.ok(parseTasks('- [ ] TASK-1 T [due:2026-12-01] [due:2026-12-02]')[0].invalid);
});

test('metadata-looking links, escaped text and code are not modified', () => {
  const source = '- [ ] TASK-1 T `[due:2026-12-01]` \\[due:2026-12-02] [due:2026-12-03](url)';
  assert.deepEqual(parseTasks(source)[0].metadata, {});
});

test('state changes follow lifecycle rules without inventing started', () => {
  assert.deepEqual(transition('TODO', 'DONE', {}, 'now'), { completed: 'now', cancelled: undefined });
  assert.deepEqual(transition('WIP', 'DONE', { started: 'old' }, 'now'), { completed: 'now', cancelled: undefined });
  assert.deepEqual(transition('DONE', 'TODO', {}, 'now'), {
    started: undefined, completed: undefined, cancelled: undefined,
  });
  assert.deepEqual(transition('WIP', 'WIP', {}, 'now'), {});
  assert.deepEqual(['TODO', 'WIP', 'DONE', 'CANCELLED'].map(s => nextStatus(s)), ['WIP', 'DONE', 'TODO', 'TODO']);
});

test('archive preserves exact complete blocks and rejects unfinished children and lazy continuation', () => {
  const source = '# Inbox\r\n\r\n- [X] TASK-1 完了 [custom:: 🐈]\r\n  - 説明\r\n  - [x] 子\r\n'
    + '- [x] TASK-2 parent\r\n  - [/] child\r\n- [ ] TASK-3 remain\r\n'
    + '- [x] TASK-4 ambiguous\r\nlazy paragraph\r\n\r\nOutside\r\n';
  const { candidates, skipped } = archiveCandidates(source);
  assert.deepEqual(candidates.map(t => t.id), ['TASK-1']);
  assert.equal(candidates[0].block, '- [X] TASK-1 完了 [custom:: 🐈]\r\n  - 説明\r\n  - [x] 子\r\n');
  assert.equal(skipped.length, 2);
  const result = applyChanges(source, candidates.map(t => ({ from: t.blockFrom, to: t.blockTo, text: '' })));
  assert.match(result, /# Inbox\r\n\r\n- \[x\] TASK-2/);
  assert.match(result, /Outside\r\n$/);
});

test('archive rejects duplicate IDs and never independently moves nested completed tasks', () => {
  const source = '- [x] TASK-1 a\n- [x] TASK-1 b\n- [ ] TASK-2 c\n  - [x] TASK-3 d\n';
  assert.equal(archiveCandidates(source).candidates.length, 0);
});

test('unfinished child protection accepts all valid nested indentation widths', () => {
  for (const width of [2, 3, 4, 5]) {
    assert.equal(archiveCandidates(`- [x] TASK-1 parent\n${' '.repeat(width)}- [ ] unfinished\n`).candidates.length, 0, `indent ${width}`);
  }
});

test('dates use valid calendar days and timestamp due boundaries', () => {
  assert.equal(parseDate('2026-02-30'), null);
  assert.equal(parseDate('2026-13-01'), null);
  assert.equal(parseDate('2026-12-01T25:00:00Z'), null);
  assert.ok(parseDate('2024-02-29'));
  const now = new Date(2026, 11, 5, 23, 59);
  assert.equal(dateDisplay({ due: '2026-12-05' }, 'TODO', now).due?.text, '今日');
  assert.equal(dateDisplay({ due: '2026-12-06' }, 'WIP', now).due?.text, '明日');
  assert.equal(dateDisplay({ due: '2026-12-03' }, 'TODO', now).due?.text, '2日超過');
  assert.equal(dateDisplay({ due: '2026-12-03' }, 'DONE', now).due, undefined);
  assert.equal(dateDisplay({ due: new Date(now.getTime() - 1000).toISOString() }, 'TODO', now).due?.tone, 'overdue');
});

test('paths reject traversal, absolute paths, aliases and overlapping roles', () => {
  assert.deepEqual(validatePaths('Inbox.md', 'Tasks/', 'Archive/Done.md'), {
    inboxPath: 'Inbox.md', tasksDirectory: 'Tasks', archivePath: 'Archive/Done.md',
  });
  for (const path of ['', '../Done.md', '/Done.md', 'C:\\Done.md', 'a/../../Done.md', 'Done.txt', 'Tasks/D.md', 'inbox.MD']) {
    assert.throws(() => validatePaths('Inbox.md', 'Tasks', path), path);
  }
  assert.throws(() => validatePaths('Tasks/Inbox.md', 'Tasks', 'Done.md'));
});

test('IDs use unbounded integers and do not reuse the maximum ID', () => {
  assert.equal(nextId(['TASK-2', 'TASK-100', 'TASK-10']), 'TASK-101');
  assert.equal(nextId(['TASK-999999999999999999999']), 'TASK-1000000000000000000000');
});

test('Assign Task ID accepts only a real unassigned checklist and preserves existing created', () => {
  const source = '# Inbox\n- [ ] title [created:: 2026-12-01]\n';
  const assigned = applyChanges(source, [assignIdChange(source, 10, 'TASK-1', '2026-12-05T00:00:00Z')]);
  assert.equal(assigned, '# Inbox\n- [ ] TASK-1 title [created:: 2026-12-01]\n');
  assert.throws(() => assignIdChange('```\n- [ ] fake\n```', 5, 'TASK-1', '2026-12-05T00:00:00Z'));
  assert.throws(() => assignIdChange('- [ ] TASK-2 exists', 3, 'TASK-1', '2026-12-05T00:00:00Z'));
});
