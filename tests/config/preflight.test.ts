import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ExtensionConfigSchema } from '../../src/config/schema.js';
import { collectPreflightProblems } from '../../src/config/preflight.js';
import type { LoadedConfig } from '../../src/config/loadConfig.js';
import { fakeJpeg, fakePng, makeTempDir, writeFile } from '../helpers.js';

const EXISTING_ID = 'a'.repeat(32);

function setup(extra: Record<string, unknown> = {}, extensionId?: string) {
  const dir = makeTempDir();
  const config = ExtensionConfigSchema.parse({
    extensionId,
    privacy: {
      singlePurpose: 'x',
      permissionJustifications: {},
      dataUsage: { collects: [], certifications: { noSellingToThirdParties: true, noUseUnrelatedToSinglePurpose: true, noUseForCreditworthinessOrLending: true } },
    },
    storeListing: {
      category: 'ツール',
      icon: 'icon.png',
      locales: { ja: { description: 'd.txt', screenshots: ['s1.png'] } },
      ...extra,
    },
    package: { zip: 'package.zip' },
  });
  const loaded: LoadedConfig = { config, baseDir: dir, configPath: `${dir}/config.yaml` };
  return { dir, loaded };
}

const ALL = new Set(['privacy', 'storeListing', 'package']);
const STORE = new Set(['storeListing']);

function writeValid(dir: string) {
  writeFile(dir, 'icon.png', fakePng(128, 128));
  writeFile(dir, 'd.txt', 'desc');
  writeFile(dir, 's1.png', fakePng(1280, 800));
  writeFile(dir, 'package.zip', 'zip');
}

test('問題が無ければ空', () => {
  const { dir, loaded } = setup({}, EXISTING_ID);
  writeValid(dir);
  assert.deepEqual(collectPreflightProblems(loaded, ALL), []);
});

test('JPEGのスクリーンショットも受け付ける(640x400)', () => {
  const { dir, loaded } = setup({}, EXISTING_ID);
  writeValid(dir);
  writeFile(dir, 's1.png', fakeJpeg(640, 400));
  assert.deepEqual(collectPreflightProblems(loaded, STORE), []);
});

test('サイズ違い・アルファあり・ファイル欠落を全部まとめて報告する', () => {
  const { dir, loaded } = setup({ marqueeTile: 'm.png' }, EXISTING_ID);
  writeValid(dir);
  writeFile(dir, 's1.png', fakePng(1000, 800, 6));
  const problems = collectPreflightProblems(loaded, STORE);
  assert.equal(problems.length, 3);
  assert.ok(problems.some((p) => p.includes('1280x800 または 640x400')));
  assert.ok(problems.some((p) => p.includes('アルファ')));
  assert.ok(problems.some((p) => p.includes('storeListing.marqueeTile') && p.includes('見つかりません')));
});

test('説明文の空・16000文字超を検出する', () => {
  const { dir, loaded } = setup({}, EXISTING_ID);
  writeValid(dir);
  writeFile(dir, 'd.txt', '  \n');
  assert.ok(collectPreflightProblems(loaded, STORE).some((p) => p.includes('空')));
  writeFile(dir, 'd.txt', 'あ'.repeat(16001));
  assert.ok(collectPreflightProblems(loaded, STORE).some((p) => p.includes('上限')));
});

test('--only に含まれないステップのファイルは検証しない。ただし新規作成時は zip を検証する', () => {
  const existing = setup({}, EXISTING_ID);
  assert.deepEqual(collectPreflightProblems(existing.loaded, new Set(['privacy'])), []);
  const fresh = setup();
  const problems = collectPreflightProblems(fresh.loaded, new Set(['privacy']));
  assert.equal(problems.length, 1);
  assert.ok(problems[0].startsWith('package.zip'));
});
