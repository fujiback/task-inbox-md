import assert from 'node:assert/strict';
import { test } from 'node:test';
import { exposeSelection, leavesDetail } from '../../src/core/inline-navigation.ts';
import { traces } from './traces.ts';

test('Quint focus and navigation decisions replay against the editor policies', async () => {
  const combinations = new Set<string>();
  for (const { file, states } of await traces('inline_navigation')) {
    for (const state of states.slice(1)) {
      const { focused, selected, empty, finalLine, modified, composing, multi, show, exit } = state as Record<string, boolean>;
      assert.equal(exposeSelection(focused, selected), show, file);
      assert.equal(leavesDetail(multi ? 2 : 1, empty, finalLine, modified, composing), exit, file);
      combinations.add([empty, finalLine, modified, composing, multi].join(','));
    }
  }
  assert.equal(combinations.size, 32);
});
