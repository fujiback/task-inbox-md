import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InlineDetailDraft } from '../src/inline-detail.ts';

test('adopts a remote edit when no local changes are pending', () => {
  const draft = new InlineDetailDraft('元', async () => {}, () => {});
  let updated = false;
  draft.changed = () => { updated = true; };
  draft.observe('別ペイン');
  assert.equal(draft.body, '別ペイン');
  assert.equal(draft.dirty, false);
  assert.equal(updated, true);
});

test('does not overwrite an unsaved local edit when the remote body changes', async () => {
  let rejectWrite!: (reason: Error) => void;
  const draft = new InlineDetailDraft('元', () => new Promise((_resolve, reject) => { rejectWrite = reject; }), () => {});
  draft.edit('ローカル');
  draft.observe('別ペイン');
  assert.equal(draft.body, 'ローカル');
  rejectWrite(new Error('本文が変更されました'));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(draft.body, 'ローカル');
  assert.match(draft.error, /未保存/);
});

test('defers a remote edit during composition until the editor is ready', () => {
  const draft = new InlineDetailDraft('元', async () => {}, () => {});
  let composing = true;
  draft.canAcceptExternal = () => !composing;
  draft.observe('別ペイン');
  assert.equal(draft.body, '元');
  composing = false;
  draft.resume();
  assert.equal(draft.body, '別ペイン');
});

test('serializes local edits and ignores matching editor notifications', async () => {
  const writes: { expected: string; body: string; resolve: () => void }[] = [];
  const draft = new InlineDetailDraft('元', (expected, body) => new Promise<void>(resolve => writes.push({ expected, body, resolve })), () => {});
  draft.edit('一');
  draft.observe('一');
  draft.edit('二');
  writes[0].resolve();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(writes[1].expected, '一');
  assert.equal(writes[1].body, '二');
  draft.observe('二');
  writes[1].resolve();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(draft.body, '二');
  assert.equal(draft.dirty, false);
});
