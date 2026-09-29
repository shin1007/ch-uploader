import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFieldRecords, type UploadState } from '../../src/config/uploadState.js';

const ID = 'a'.repeat(32);
const T1 = new Date('2026-09-29T00:00:00.000Z');
const T2 = new Date('2026-09-30T00:00:00.000Z');

test('初回は new、同じ内容なら unchanged で日時を据え置き、変われば changed で日時を更新', () => {
  const state: UploadState = { version: 1, items: {} };
  assert.deepEqual(applyFieldRecords(state, ID, { a: 'h1', b: 'h2' }, T1), { a: 'new', b: 'new' });
  assert.deepEqual(applyFieldRecords(state, ID, { a: 'h1', b: 'h3' }, T2), { a: 'unchanged', b: 'changed' });
  const fields = state.items[ID].fields!;
  assert.equal(fields.a.appliedAt, T1.toISOString());
  assert.equal(fields.b.appliedAt, T2.toISOString());
});

test('既存のスクリーンショット記録を壊さない', () => {
  const state: UploadState = { version: 1, items: { [ID]: { screenshots: { ja: ['x'] } } } };
  applyFieldRecords(state, ID, { a: 'h1' }, T1);
  assert.deepEqual(state.items[ID].screenshots, { ja: ['x'] });
});
