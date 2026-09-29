import type { Page } from 'playwright';
import type { LoadedConfig } from '../config/loadConfig.js';
import { resolveAssetPath } from '../config/loadConfig.js';
import { DashboardPage } from '../pages/DashboardPage.js';
import { PackageTab } from '../pages/PackageTab.js';
import { hashFile } from '../config/uploadState.js';
import { logger } from '../utils/logger.js';
import { recordAppliedFields } from './recordFields.js';

export async function runPackageUploadStep(page: Page, loaded: LoadedConfig): Promise<void> {
  const dashboard = new DashboardPage(page);
  await dashboard.switchTab('package');

  const tab = new PackageTab(page);
  const zipPath = resolveAssetPath(loaded, loaded.config.package.zip);

  logger.info(`パッケージをアップロード: ${zipPath}`);
  await tab.uploadPackage(zipPath);
  recordPackageApplied(loaded);
}

/** アップロード完了を確認できた zip の内容ハッシュを記録する(新規アイテム作成時のアップロードでも使う)。 */
export function recordPackageApplied(loaded: LoadedConfig): void {
  recordAppliedFields(loaded, 'パッケージ', {
    'package.zip': hashFile(resolveAssetPath(loaded, loaded.config.package.zip)),
  });
}
