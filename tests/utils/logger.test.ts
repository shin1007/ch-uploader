import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { logger } from '../../src/utils/logger.js';
import { makeTempDir } from '../helpers.js';

test('startFileLog: info/warn/error がファイルに残り、警告サマリーも追記される', () => {
  const dir = makeTempDir();
  const orig = { log: console.log, warn: console.warn, error: console.error };
  console.log = console.warn = console.error = () => {};
  try {
    const path = logger.startFileLog(join(dir, 'logs'));
    assert.ok(path);
    logger.info('情報です');
    logger.warn('警告です');
    logger.error('失敗しました', new Error('boom'));
    logger.printWarningSummary();
    const text = readFileSync(path!, 'utf-8');
    assert.match(text, /\[INFO\] 情報です/);
    assert.match(text, /\[WARN\] 警告です/);
    assert.match(text, /\[ERROR\] 失敗しました[\s\S]*boom/);
    assert.match(text, /要確認: 警告が 1 件/);
  } finally {
    Object.assign(console, orig);
  }
});

test('startFileLog: 古いログは30件を超えないよう削除される', () => {
  const dir = makeTempDir();
  for (let i = 0; i < 35; i++) {
    writeFileSync(join(dir, `run-2000-01-01T00-00-${String(i).padStart(2, '0')}-000Z.log`), 'x');
  }
  const origLog = console.log;
  console.log = () => {};
  try {
    logger.startFileLog(dir);
    logger.info('新しいログを1行書いて、ファイルを実体化する');
  } finally {
    console.log = origLog;
  }
  const logs = readdirSync(dir).filter((f) => f.endsWith('.log'));
  assert.equal(logs.length, 30);
});
