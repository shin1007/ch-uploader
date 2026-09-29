import type { Page } from 'playwright';
import type { LoadedConfig } from '../config/loadConfig.js';
import { DashboardPage } from '../pages/DashboardPage.js';
import { hashString } from '../config/uploadState.js';
import { PrivacyTab } from '../pages/PrivacyTab.js';
import { logger } from '../utils/logger.js';
import { recordAppliedFields } from './recordFields.js';

export async function runPrivacyStep(page: Page, loaded: LoadedConfig): Promise<void> {
  const { config } = loaded;
  const dashboard = new DashboardPage(page);
  await dashboard.switchTab('privacy');

  const tab = new PrivacyTab(page);
  logger.info('単一用途を入力');
  await tab.fillSinglePurpose(config.privacy.singlePurpose);

  logger.info('権限が必要な理由を入力');
  await tab.fillPermissionJustifications(config.privacy.permissionJustifications);

  logger.info('リモートコード使用有無を設定');
  await tab.setUsesRemoteCode(config.privacy.usesRemoteCode);

  logger.info('データ使用に関する開示を設定');
  await tab.setDataUsageCollects(config.privacy.dataUsage.collects);
  await tab.agreeToCertifications(config.privacy.dataUsage.certifications);

  if (config.privacy.privacyPolicyUrl) {
    logger.info('プライバシーポリシーURLを入力');
    await tab.fillPrivacyPolicyUrl(config.privacy.privacyPolicyUrl);
  } else {
    // 未指定なら既存値も消して config と同じ状態(空)にする
    logger.info('プライバシーポリシーURL未指定のため空にする');
    await tab.fillPrivacyPolicyUrl('');
  }

  const result = await dashboard.saveDraft();
  if (result !== 'saved') {
    logger.warn('下書き保存がスキップされたため、プライバシー項目の反映日時を記録しませんでした。');
    return;
  }
  const { privacy } = config;
  const entries: Record<string, string> = {
    'privacy.singlePurpose': hashString(privacy.singlePurpose),
    'privacy.usesRemoteCode': hashString(String(privacy.usesRemoteCode)),
    'privacy.dataUsage': hashString(
      JSON.stringify({ collects: [...privacy.dataUsage.collects].sort(), certifications: privacy.dataUsage.certifications }),
    ),
    'privacy.privacyPolicyUrl': hashString(privacy.privacyPolicyUrl ?? ''),
  };
  for (const [permission, reason] of Object.entries(privacy.permissionJustifications)) {
    entries[`privacy.permission.${permission}`] = hashString(reason);
  }
  recordAppliedFields(loaded, 'プライバシー', entries);
}
