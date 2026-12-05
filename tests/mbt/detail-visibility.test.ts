import assert from 'node:assert/strict';
import { test } from 'node:test';
import { showDetail } from '../../src/core/detail-visibility.ts';
import { traces } from './traces.ts';

test('Quint visibility traces replay valid, closed, duplicate and unsaved states', async () => {
  const combinations = new Set<string>();
  for (const { file, states } of await traces('detail_visibility')) {
    for (const state of states.slice(1)) {
      const { valid, closed, unique, dirty, hasBody, opened, visible } = state as Record<string, boolean>;
      assert.equal(showDetail(valid, closed, unique, dirty, hasBody, opened), visible, file);
      combinations.add([valid, closed, unique, dirty, hasBody, opened].join(','));
    }
  }
  assert.equal(combinations.size, 64);
});
