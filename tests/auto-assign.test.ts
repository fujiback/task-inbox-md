import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { EditorState } from '@codemirror/state';
import { enterCandidate, mapCandidate, confirmedEnter } from '../src/core/auto-assign.ts';

test('accepts a confirmed line when further lines were entered before verification', () => {
  const original = '# Inbox\n- [ ] はじめ';
  const before = EditorState.create({ doc: original }).doc;
  const candidate = enterCandidate(original, original.length)!;
  const after = EditorState.create({ doc: `${original}\n- [ ] 次のタスク\n- [ ] ` }).doc;
  assert.equal(confirmedEnter(before, after, candidate), true);
  assert.equal(confirmedEnter(before, before, candidate), false);
  assert.equal(confirmedEnter(before, EditorState.create({ doc: '# Inbox\n- [ ] 変更\n' }).doc, candidate), false);
  assert.equal(confirmedEnter(before, EditorState.create({ doc: `${original}追記\n` }).doc, candidate), false);
  const beforeFollowing = EditorState.create({ doc: `${original}\n既存の次行` }).doc;
  const changedFollowing = EditorState.create({ doc: `${original}\n既存の次行に追記` }).doc;
  assert.equal(confirmedEnter(beforeFollowing, changedFollowing, candidate), false);
});

test('recognizes a complete Japanese checklist only at the end of the line', () => {
  const text = '# Inbox\n- [ ] あああああ';
  assert.deepEqual(enterCandidate(text, text.length), { from: 8, to: text.length, raw: '- [ ] あああああ' });
  assert.equal(enterCandidate(text, text.length - 1), null);
  for (const input of [
    '- [ ] ', '- [ ] TASK-12 既存', '- [ ] [created:: 2026-12-05]',
    '```\n- [ ] 中身\n```', '---\n- [ ] 中身\n---', '    - [ ] コード',
    '- [ ] 中身 [due:: 不正]',
  ]) {
    const offset = input.includes('中身') ? input.indexOf('中身') + '中身'.length : input.length;
    assert.equal(enterCandidate(input, offset), null, input);
  }
});

test('tracks edits outside the line and refuses edits touching it', () => {
  const text = '前\n- [ ] あああ\n次';
  const task = enterCandidate(text, text.indexOf('\n次'))!;
  const state = EditorState.create({ doc: text });
  const after = state.changes({ from: text.length, insert: '入力' });
  assert.deepEqual(mapCandidate(task, after), task);
  const before = state.changes({ from: 0, insert: '新しい行\n' });
  assert.deepEqual(mapCandidate(task, before), { ...task, from: task.from + 5, to: task.to + 5 });
  const inside = state.changes({ from: task.from + 6, insert: '変更' });
  assert.equal(mapCandidate(task, inside), null);
  const deleted = state.changes({ from: task.from, to: task.to + 1 });
  assert.equal(mapCandidate(task, deleted), null);
});
