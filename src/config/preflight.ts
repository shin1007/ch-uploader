import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { LoadedConfig } from './loadConfig.js';
import { readImageInfo } from '../utils/imageInfo.js';

const DESCRIPTION_MAX = 16000;

interface SizeRule {
  label: string;
  sizes: Array<[number, number]>;
  /** スクリーンショットはJPEG可・アルファなしPNGのみ。他のアセットはPNG/JPEGとも可だが同様にアルファは避ける */
  noAlpha: boolean;
}

const RULES = {
  icon: { label: 'ショップ アイコン', sizes: [[128, 128]], noAlpha: false },
  screenshot: { label: 'スクリーンショット', sizes: [[1280, 800], [640, 400]], noAlpha: true },
  promoTileSmall: { label: 'プロモーション タイル(小)', sizes: [[440, 280]], noAlpha: true },
  marqueeTile: { label: 'マーキー プロモーション タイル', sizes: [[1400, 560]], noAlpha: true },
} satisfies Record<string, SizeRule>;

/**
 * ブラウザを起動する前に、入稿データをローカルだけで検証する。
 * スクリーンショットは「既存を全削除してから入れ直す」ため、アップロード途中で不備が見つかると
 * 削除だけ済んだ状態になってしまう。それを避けるため、ダッシュボードに触る前に全問題をまとめて報告する。
 * 検証できない項目(ダッシュボード側の独自判定)は対象外。
 */
export function collectPreflightProblems(loaded: LoadedConfig, steps: ReadonlySet<string>): string[] {
  const { config, baseDir } = loaded;
  const problems: string[] = [];

  const checkImage = (relPath: string, rule: SizeRule, name: string) => {
    const abs = resolve(baseDir, relPath);
    if (!existsSync(abs)) {
      problems.push(`${name}: ファイルが見つかりません: ${abs}`);
      return;
    }
    try {
      const info = readImageInfo(abs);
      if (!rule.sizes.some(([w, h]) => w === info.width && h === info.height)) {
        const expected = rule.sizes.map(([w, h]) => `${w}x${h}`).join(' または ');
        problems.push(`${name}: ${rule.label}は ${expected} が必要ですが ${info.width}x${info.height} です (${abs})`);
      }
      if (rule.noAlpha && info.hasAlpha) {
        problems.push(`${name}: ${rule.label}はアルファチャンネルなしの画像が必要です (${abs})`);
      }
    } catch (e) {
      problems.push(`${name}: ${e instanceof Error ? e.message : String(e)} (${abs})`);
    }
  };

  const { storeListing, package: pkg } = config;
  if (steps.has('storeListing')) checkStoreListing();
  // 新規作成(extensionId 未設定)時は --only に関わらず zip を使う
  if (steps.has('package') || !config.extensionId) {
    const zipPath = resolve(baseDir, pkg.zip);
    if (!existsSync(zipPath)) problems.push(`package.zip: ファイルが見つかりません: ${zipPath}`);
  }
  return problems;

  function checkStoreListing() {
  checkImage(storeListing.icon, RULES.icon, 'storeListing.icon');
  if (storeListing.promoTileSmall) checkImage(storeListing.promoTileSmall, RULES.promoTileSmall, 'storeListing.promoTileSmall');
  if (storeListing.marqueeTile) checkImage(storeListing.marqueeTile, RULES.marqueeTile, 'storeListing.marqueeTile');

  for (const [locale, listing] of Object.entries(storeListing.locales)) {
    const descPath = resolve(baseDir, listing.description);
    if (!existsSync(descPath)) {
      problems.push(`storeListing.locales.${locale}.description: ファイルが見つかりません: ${descPath}`);
    } else {
      const text = readFileSync(descPath, 'utf-8');
      if (text.trim().length === 0) {
        problems.push(`storeListing.locales.${locale}.description: 説明文が空です (${descPath})`);
      } else if (text.length > DESCRIPTION_MAX) {
        problems.push(`storeListing.locales.${locale}.description: ${DESCRIPTION_MAX}文字の上限を超えています (${text.length}文字)`);
      }
    }
    listing.screenshots.forEach((p, i) =>
      checkImage(p, RULES.screenshot, `storeListing.locales.${locale}.screenshots[${i}]`),
    );
  }
  }
}
