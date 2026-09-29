import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseImageInfo } from '../../src/utils/imageInfo.js';
import { fakeJpeg, fakePng } from '../helpers.js';

test('PNGのサイズとアルファ有無を読む', () => {
  assert.deepEqual(parseImageInfo(fakePng(1280, 800, 2)), { format: 'png', width: 1280, height: 800, hasAlpha: false });
  assert.equal(parseImageInfo(fakePng(10, 10, 6)).hasAlpha, true);
  assert.equal(parseImageInfo(fakePng(10, 10, 4)).hasAlpha, true);
  assert.equal(parseImageInfo(fakePng(10, 10, 3)).hasAlpha, false);
});

test('JPEGのサイズを読む', () => {
  assert.deepEqual(parseImageInfo(fakeJpeg(640, 400)), { format: 'jpeg', width: 640, height: 400, hasAlpha: false });
});

test('画像でないファイルはエラー', () => {
  assert.throws(() => parseImageInfo(Buffer.from('hello world')), /認識できない/);
});
