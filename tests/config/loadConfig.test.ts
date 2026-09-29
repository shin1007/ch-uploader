import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfig, persistExtensionId, resolveAssetPath, resolveConfigPath } from '../../src/config/loadConfig.js';
import { makeTempDir, writeFile } from '../helpers.js';

const YAML = `privacy:
  singlePurpose: x
  permissionJustifications: { storage: y }
  dataUsage:
    collects: []
    certifications: { noSellingToThirdParties: true, noUseUnrelatedToSinglePurpose: true, noUseForCreditworthinessOrLending: true }
storeListing:
  category: ツール
  icon: assets/icon.png
  locales:
    ja: { description: d.txt, screenshots: [s.png] }
package: { zip: package.zip }
`;

const ID = 'a'.repeat(32);

test('ディレクトリ指定でも config.yaml 指定でも同じファイルに解決される', () => {
  const dir = makeTempDir();
  writeFile(dir, 'store/config.yaml', YAML);
  assert.equal(resolveConfigPath(join(dir, 'store')), resolveConfigPath(join(dir, 'store', 'config.yaml')));
});

test('存在しないパス・config.yaml の無いディレクトリはエラー', () => {
  const dir = makeTempDir();
  assert.throws(() => resolveConfigPath(join(dir, 'nope')), /存在しません/);
  assert.throws(() => resolveConfigPath(dir), /config.yaml が見つかりません/);
});

test('アセットパスは config.yaml のあるディレクトリ基準で解決される', () => {
  const dir = makeTempDir();
  writeFile(dir, 'store/config.yaml', YAML);
  writeFile(dir, 'store/assets/icon.png', 'x');
  const loaded = loadConfig(join(dir, 'store'));
  assert.equal(loaded.baseDir, join(dir, 'store'));
  assert.equal(resolveAssetPath(loaded, 'assets/icon.png'), join(dir, 'store', 'assets', 'icon.png'));
  assert.throws(() => resolveAssetPath(loaded, 'missing.png'), /見つかりません/);
});

test('persistExtensionId: 先頭に1行追記し、他の内容(コメント含む)は保持する', () => {
  const dir = makeTempDir();
  writeFile(dir, 'config.yaml', `# comment\n${YAML}`);
  const p = join(dir, 'config.yaml');
  persistExtensionId(p, ID);
  assert.equal(readFileSync(p, 'utf-8'), `extensionId: "${ID}"\n# comment\n${YAML}`);
  assert.equal(loadConfig(p).config.extensionId, ID);
});

test('persistExtensionId: `---` の直後に挿入し、既存の extensionId は上書きしない', () => {
  const dir = makeTempDir();
  writeFile(dir, 'config.yaml', `---\n${YAML}`);
  const p = join(dir, 'config.yaml');
  persistExtensionId(p, ID);
  assert.ok(readFileSync(p, 'utf-8').startsWith(`---\nextensionId: "${ID}"\n`));
  const before = readFileSync(p, 'utf-8');
  persistExtensionId(p, 'b'.repeat(32));
  assert.equal(readFileSync(p, 'utf-8'), before);
});
