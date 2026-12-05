import assert from 'node:assert/strict';
import { test } from 'node:test';
import { showDetail } from '../src/core/detail-visibility.ts';

test('empty saved details stay hidden until explicitly opened', () => {
  assert.equal(showDetail(true, false, true, false, false, false), false);
  assert.equal(showDetail(true, false, true, false, false, true), true);
  assert.equal(showDetail(true, false, true, false, true, false), true);
  assert.equal(showDetail(false, false, true, true, false, true), true);
  assert.equal(showDetail(true, true, true, false, true, true), false);
});
