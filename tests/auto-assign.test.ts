import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { EditorState } from '@codemirror/state';
import { enterCandidate, mapCandidate } from '../src/core/auto-assign.ts';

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
