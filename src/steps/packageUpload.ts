import type { Page } from 'playwright';
import type { LoadedConfig } from '../config/loadConfig.js';
import { resolveAssetPath } from '../config/loadConfig.js';
import { DashboardPage } from '../pages/DashboardPage.js';
import { PackageTab } from '../pages/PackageTab.js';
import { logger } from '../utils/logger.js';

export async function runPackageUploadStep(page: Page, loaded: LoadedConfig): Promise<void> {
  const dashboard = new DashboardPage(page);
  await dashboard.switchTab('package');

  const tab = new PackageTab(page);
  const zipPath = resolveAssetPath(loaded, loaded.config.package.zip);

  logger.info(`パッケージをアップロード: ${zipPath}`);
  await tab.uploadPackage(zipPath);
}
