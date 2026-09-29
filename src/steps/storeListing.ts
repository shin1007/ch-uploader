import { readFileSync } from 'node:fs';
import type { Page } from 'playwright';
import type { LoadedConfig } from '../config/loadConfig.js';
import { resolveAssetPath } from '../config/loadConfig.js';
import {
  clearScreenshotHashes,
  getScreenshotHashes,
  hashFile,
  hashString,
  loadState,
  planScreenshotSync,
  saveState,
  setScreenshotHashes,
  type UploadState,
} from '../config/uploadState.js';
import { DashboardPage } from '../pages/DashboardPage.js';
import { StoreListingTab } from '../pages/StoreListingTab.js';
import { logger } from '../utils/logger.js';
import { recordAppliedFields } from './recordFields.js';

export interface StoreListingOptions {
  /** true なら前回の記録を無視して、スクリーンショットを全削除→入れ直しする */
  resetScreenshots?: boolean;
}

/** 項目キー → 反映した内容のハッシュ。ファイルはファイル内容、テキストは文字列のハッシュ。 */
function collectFieldHashes(loaded: LoadedConfig): Record<string, string> {
  const sl = loaded.config.storeListing;
  const entries: Record<string, string> = {
    'storeListing.category': hashString(sl.category),
    'storeListing.icon': hashFile(resolveAssetPath(loaded, sl.icon)),
    'storeListing.adultContent': hashString(String(sl.adultContent)),
  };
  if (sl.promoVideoUrl) entries['storeListing.promoVideoUrl'] = hashString(sl.promoVideoUrl);
  if (sl.promoTileSmall) entries['storeListing.promoTileSmall'] = hashFile(resolveAssetPath(loaded, sl.promoTileSmall));
  if (sl.marqueeTile) entries['storeListing.marqueeTile'] = hashFile(resolveAssetPath(loaded, sl.marqueeTile));
  const homepageUrl = sl.homepageUrl ?? sl.websiteUrl;
  if (homepageUrl) entries['storeListing.homepageUrl'] = hashString(homepageUrl);
  if (sl.supportUrl) entries['storeListing.supportUrl'] = hashString(sl.supportUrl);
  for (const [locale, listing] of Object.entries(sl.locales)) {
    entries[`storeListing.locale.${locale}.description`] = hashFile(resolveAssetPath(loaded, listing.description));
    entries[`storeListing.locale.${locale}.screenshots`] = hashString(
      listing.screenshots.map((p) => hashFile(resolveAssetPath(loaded, p))).join(','),
    );
  }
  return entries;
}

export async function runStoreListingStep(
  page: Page,
  loaded: LoadedConfig,
  options: StoreListingOptions = {},
): Promise<void> {
  const { config } = loaded;
  if (!config.extensionId) throw new Error('extensionId が未確定のため、スクリーンショットの記録を扱えません。');
  const extensionId: string = config.extensionId;
  const state = loadState(loaded.baseDir);
  /** 今回アップロードし直したロケール → ハッシュ。下書き保存に成功してから記録に反映する */
  const pendingRecords = new Map<string, string[]>();
  const dashboard = new DashboardPage(page);
  await dashboard.switchTab('storeListing');

  const tab = new StoreListingTab(page);

  logger.info('カテゴリを設定');
  await tab.selectCategory(config.storeListing.category);

  logger.info('ショップアイコンを設定');
  await tab.setIcon(resolveAssetPath(loaded, config.storeListing.icon));

  if (config.storeListing.promoVideoUrl) {
    logger.info('プロモーション動画URLを設定');
    await tab.setPromoVideoUrl(config.storeListing.promoVideoUrl);
  }

  if (config.storeListing.promoTileSmall) {
    logger.info('プロモーションタイル(小)を設定');
    await tab.setPromoTileSmall(resolveAssetPath(loaded, config.storeListing.promoTileSmall));
  }

  if (config.storeListing.marqueeTile) {
    logger.info('マーキープロモーションタイルを設定');
    await tab.setMarqueeTile(resolveAssetPath(loaded, config.storeListing.marqueeTile));
  }

  const homepageUrl = config.storeListing.homepageUrl ?? config.storeListing.websiteUrl;
  if (homepageUrl) {
    await tab.fillHomepageUrl(homepageUrl);
  }
  if (config.storeListing.supportUrl) {
    await tab.fillSupportUrl(config.storeListing.supportUrl);
  }

  logger.info(`成人向けコンテンツ: ${config.storeListing.adultContent}`);
  await tab.setAdultContent(config.storeListing.adultContent);

  logger.info(`デフォルト言語を確認: ${config.storeListing.defaultLocale}`);
  await tab.assertDefaultLocale(config.storeListing.defaultLocale);

  const defaultLocaleListing = config.storeListing.locales[config.storeListing.defaultLocale];
  if (!defaultLocaleListing) {
    throw new Error(
      `defaultLocale (${config.storeListing.defaultLocale}) に対応する locales エントリが config.yaml にありません。`,
    );
  }

  // デフォルトロケールを先頭に、残りは定義順で処理する
  const localeEntries = Object.entries(config.storeListing.locales);
  const orderedLocales = [
    [config.storeListing.defaultLocale, defaultLocaleListing] as const,
    ...localeEntries.filter(([locale]) => locale !== config.storeListing.defaultLocale),
  ];

  for (const [locale, listing] of orderedLocales) {
    logger.info(`ロケール(${locale})の説明・スクリーンショットを設定`);
    await tab.switchToLocale(locale);

    const descriptionText = readFileSync(resolveAssetPath(loaded, listing.description), 'utf-8');
    await tab.fillDescription(descriptionText);
    await syncScreenshots(tab, loaded, state, locale, listing.screenshots, options.resetScreenshots ?? false);
  }

  const result = await dashboard.saveDraft();
  if (result === 'saved') {
    // 保存まで成功した内容だけを「ダッシュボード上の現状」として記録する
    for (const [locale, hashes] of pendingRecords) setScreenshotHashes(state, extensionId, locale, hashes);
    saveState(loaded.baseDir, state);
    recordAppliedFields(loaded, 'ストアの掲載情報', collectFieldHashes(loaded));
  } else {
    if (pendingRecords.size > 0) {
      logger.warn('下書き保存がスキップされたため、スクリーンショットの記録を更新しませんでした。次回は全置換になります。');
    }
    logger.warn('下書き保存がスキップされたため、ストアの掲載情報の反映日時を記録しませんでした。');
  }

  /**
   * 前回アップロード時の記録(内容ハッシュ)と比べ、差分だけをダッシュボードに反映する。
   * 記録が無い・枚数が合わない場合は全削除→入れ直しにフォールバックする。
   */
  async function syncScreenshots(
    tab: StoreListingTab,
    loaded: LoadedConfig,
    state: UploadState,
    locale: string,
    screenshots: string[],
    force: boolean,
  ): Promise<void> {
    const paths = screenshots.map((p) => resolveAssetPath(loaded, p));
    const desired = paths.map(hashFile);
    const plan = planScreenshotSync(getScreenshotHashes(state, extensionId, locale), await tab.countScreenshots(), desired, force);

    if (plan.mode === 'skip') {
      logger.info(`ロケール(${locale})のスクリーンショットは前回から変更なし。スキップ`);
      return;
    }
    // ダッシュボードを変更する前に記録を「不明」に戻す。途中で失敗しても古い記録を信じないため。
    clearScreenshotHashes(state, extensionId, locale);
    saveState(loaded.baseDir, state);

    let keep = 0;
    if (plan.mode === 'full') {
      logger.info(`ロケール(${locale})のスクリーンショットを全置換します(${plan.reason})`);
    } else {
      keep = plan.keep;
      logger.info(`ロケール(${locale})のスクリーンショットを差分更新します(先頭 ${keep} 枚は維持)`);
    }
    for (let count = await tab.countScreenshots(); count > keep; count--) {
      await tab.deleteScreenshotAt(count - 1);
    }
    for (const p of paths.slice(keep)) {
      await tab.appendScreenshot(p);
    }
    pendingRecords.set(locale, desired);
  }
}
