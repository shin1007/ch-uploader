import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  STATE_FILE_NAME,
  clearScreenshotHashes,
  getScreenshotHashes,
  hashFile,
  loadState,
  planScreenshotSync,
  saveState,
  setScreenshotHashes,
} from '../../src/config/uploadState.js';
import { makeTempDir, writeFile } from '../helpers.js';

test('planScreenshotSync: 記録が無ければ全置換', () => {
  const plan = planScreenshotSync(undefined, 2, ['a', 'b']);
  assert.equal(plan.mode, 'full');
});

test('planScreenshotSync: 記録の枚数がダッシュボードと違えば全置換(手動編集を疑う)', () => {
  const plan = planScreenshotSync(['a', 'b'], 3, ['a', 'b']);
  assert.equal(plan.mode, 'full');
});

test('planScreenshotSync: --reset-screenshots は常に全置換', () => {
  assert.equal(planScreenshotSync(['a'], 1, ['a'], true).mode, 'full');
});

test('planScreenshotSync: 同一なら skip', () => {
  assert.deepEqual(planScreenshotSync(['a', 'b'], 2, ['a', 'b']), { mode: 'skip' });
});

test('planScreenshotSync: 末尾に追加なら既存を維持して追加のみ', () => {
  assert.deepEqual(planScreenshotSync(['a', 'b'], 2, ['a', 'b', 'c']), { mode: 'incremental', keep: 2 });
});

test('planScreenshotSync: 末尾が減ったら残りを維持', () => {
  assert.deepEqual(planScreenshotSync(['a', 'b', 'c'], 3, ['a', 'b']), { mode: 'incremental', keep: 2 });
});

test('planScreenshotSync: 途中の1枚が差し替わったらそこから後ろを入れ直す', () => {
  assert.deepEqual(planScreenshotSync(['a', 'b', 'c'], 3, ['a', 'X', 'c']), { mode: 'incremental', keep: 1 });
});

test('planScreenshotSync: 順序が入れ替わったら最初の食い違いから入れ直す', () => {
  assert.deepEqual(planScreenshotSync(['a', 'b', 'c'], 3, ['b', 'a', 'c']), { mode: 'incremental', keep: 0 });
});

test('状態ファイルの保存・読み込み・記録の消去', () => {
  const dir = makeTempDir();
  const state = loadState(dir);
  assert.deepEqual(state, { version: 1, items: {} });

  setScreenshotHashes(state, 'ID1', 'ja', ['h1', 'h2']);
  setScreenshotHashes(state, 'ID1', 'en', ['h3']);
  saveState(dir, state);

  const reloaded = loadState(dir);
  assert.deepEqual(getScreenshotHashes(reloaded, 'ID1', 'ja'), ['h1', 'h2']);
  assert.equal(getScreenshotHashes(reloaded, 'ID2', 'ja'), undefined);

  clearScreenshotHashes(reloaded, 'ID1', 'ja');
  assert.equal(getScreenshotHashes(reloaded, 'ID1', 'ja'), undefined);
  assert.deepEqual(getScreenshotHashes(reloaded, 'ID1', 'en'), ['h3']);
  // 存在しない拡張機能に対しても落ちない
  clearScreenshotHashes(reloaded, 'NOPE', 'ja');
});

test('壊れた状態ファイルは「記録なし」として扱う', () => {
  const dir = makeTempDir();
  writeFileSync(join(dir, STATE_FILE_NAME), '{ not json');
  assert.deepEqual(loadState(dir), { version: 1, items: {} });
});

test('hashFile は内容が同じなら同じ、違えば違う(更新日時に依存しない)', () => {
  const dir = makeTempDir();
  writeFile(dir, 'a.png', 'same');
  writeFile(dir, 'b.png', 'same');
  writeFile(dir, 'c.png', 'different');
  assert.equal(hashFile(join(dir, 'a.png')), hashFile(join(dir, 'b.png')));
  assert.notEqual(hashFile(join(dir, 'a.png')), hashFile(join(dir, 'c.png')));
});
