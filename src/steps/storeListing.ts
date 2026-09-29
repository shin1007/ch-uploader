import { readFileSync } from 'node:fs';
import type { Page } from 'playwright';
import type { LoadedConfig } from '../config/loadConfig.js';
import { resolveAssetPath } from '../config/loadConfig.js';
import { DashboardPage } from '../pages/DashboardPage.js';
import { StoreListingTab } from '../pages/StoreListingTab.js';
import { logger } from '../utils/logger.js';

export async function runStoreListingStep(page: Page, loaded: LoadedConfig): Promise<void> {
  const { config } = loaded;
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

  if (config.storeListing.websiteUrl) {
    await tab.fillWebsiteUrl(config.storeListing.websiteUrl);
  }
  if (config.storeListing.supportUrl) {
    await tab.fillSupportUrl(config.storeListing.supportUrl);
  }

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
    await tab.addScreenshots(listing.screenshots.map((p) => resolveAssetPath(loaded, p)));
  }

  await dashboard.saveDraft();
}
