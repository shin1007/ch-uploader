import type { Page } from 'playwright';
import type { ExtensionConfig } from '../config/schema.js';
import { checkByLabel, fillByLabel } from './fieldHelpers.js';

/**
 * データ使用カテゴリ → 実UI上のラベル文字列。
 * 確認済みのものだけをマッピングしている。未確認カテゴリはCLAUDE.md「未確定事項」参照。
 */
const DATA_USAGE_LABELS: Partial<Record<ExtensionConfig['privacy']['dataUsage']['collects'][number], string>> = {
  authenticationInfo: '認証に関する情報',
  personalCommunications: '個人的コミュニケーション',
  location: '位置情報',
  webHistory: 'ウェブ履歴',
  userActivity: 'ユーザーのアクティビティ',
  websiteContent: 'ウェブサイトのコンテンツ',
};

const CERTIFICATION_LABELS = {
  noSellingToThirdParties: '第三者にユーザーデータを販売、転送しません',
  noUseUnrelatedToSinglePurpose: 'アイテムの唯一の目的と関係のない目的でユーザーデータを使用または転送しません',
  noUseForCreditworthinessOrLending: '信用力を判断する目的または融資目的でユーザーデータを使用または転送しません',
} as const;

export class PrivacyTab {
  constructor(private readonly page: Page) {}

  async fillSinglePurpose(text: string): Promise<void> {
    await fillByLabel(this.page, '単一用途の説明', text);
  }

  /**
   * key は manifest.json の permissions / host_permissions の値と一致させる想定。
   * ラベルは「<permission名> が必要な理由」という命名規則(実機で storage / host permission で確認済み)。
   */
  async fillPermissionJustifications(justifications: Record<string, string>): Promise<void> {
    for (const [permission, reason] of Object.entries(justifications)) {
      await fillByLabel(this.page, `${permission} が必要な理由`, reason);
    }
  }

  async setUsesRemoteCode(uses: boolean): Promise<void> {
    const label = uses ? 'はい、リモートコード' : 'いいえ、リモートコード';
    await this.page.getByText(label, { exact: false }).click();
  }

  async setDataUsageCollects(collects: ExtensionConfig['privacy']['dataUsage']['collects']): Promise<void> {
    for (const category of collects) {
      const label = DATA_USAGE_LABELS[category];
      if (!label) {
        throw new Error(
          `データ使用カテゴリ "${category}" のUIラベルが未確認です。実際のダッシュボードで確認してから src/pages/PrivacyTab.ts の DATA_USAGE_LABELS に追加してください。`,
        );
      }
      await checkByLabel(this.page, label, true);
    }
  }

  async agreeToCertifications(certifications: ExtensionConfig['privacy']['dataUsage']['certifications']): Promise<void> {
    if (certifications.noSellingToThirdParties) {
      await checkByLabel(this.page, CERTIFICATION_LABELS.noSellingToThirdParties, true);
    }
    if (certifications.noUseUnrelatedToSinglePurpose) {
      await checkByLabel(this.page, CERTIFICATION_LABELS.noUseUnrelatedToSinglePurpose, true);
    }
    if (certifications.noUseForCreditworthinessOrLending) {
      await checkByLabel(this.page, CERTIFICATION_LABELS.noUseForCreditworthinessOrLending, true);
    }
  }

  async fillPrivacyPolicyUrl(url: string): Promise<void> {
    await fillByLabel(this.page, 'プライバシー ポリシーの URL', url);
  }
}
