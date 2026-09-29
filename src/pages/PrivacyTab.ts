import type { Page } from 'playwright';
import type { ExtensionConfig } from '../config/schema.js';
import { checkByLabel, fillByLabel } from './fieldHelpers.js';

/**
 * データ使用カテゴリ → 実UI上のラベル文字列。
 * 2026-09-29 に実機のチェックボックス9種すべてのラベルを確認済み。
 */
const DATA_USAGE_LABELS: Record<ExtensionConfig['privacy']['dataUsage']['collects'][number], string> = {
  personallyIdentifiableInfo: '個人を特定できる情報',
  healthInfo: '健康に関する情報',
  financialAndPaymentInfo: '財務状況や支払いに関する情報',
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

const HOST_PERMISSION_KEY = 'host permission';
const HOST_PERMISSION_LABEL = 'ホスト権限';

export class PrivacyTab {
  constructor(private readonly page: Page) {}

  async fillSinglePurpose(text: string): Promise<void> {
    await fillByLabel(this.page, '単一用途の説明', text);
  }

  /**
   * key は manifest.json の permissions / host_permissions の値と一致させる想定。
   * ラベルは「<permission名> が必要な理由」という命名規則。ただし host_permissions 分だけは
   * 日本語UIで「ホスト権限 が必要な理由」と表示される(2026-09-29 実機で確認)ため、
   * config 上のキー "host permission" をその表記に読み替える。
   */
  async fillPermissionJustifications(justifications: Record<string, string>): Promise<void> {
    for (const [permission, reason] of Object.entries(justifications)) {
      const name = permission === HOST_PERMISSION_KEY ? HOST_PERMISSION_LABEL : permission;
      await fillByLabel(this.page, `${name} が必要な理由`, reason);
    }
  }

  async setUsesRemoteCode(uses: boolean): Promise<void> {
    // ラベルは「はい、<span>リモートコード</span> を使用しています」のように入れ子。テキスト一致だと
    // 別要素を掴んで反対側が選ばれうるため、radio の aria-labelledby 由来の名前で特定して状態を検証する。
    const name = uses ? /^はい、\s*リモートコード/ : /^いいえ、\s*リモートコード/;
    const radio = this.page.getByRole('radio', { name });
    await radio.check();
    if (!(await radio.isChecked())) {
      throw new Error(`リモートコードのラジオを ${uses ? '「はい」' : '「いいえ」'} にできませんでした`);
    }
  }

  /**
   * 全カテゴリについて「collects に含まれれば ON、含まれなければ OFF」に揃える。
   * config から外したカテゴリのチェックも外れる(再実行で config と同じ状態に収束する)。
   */
  async setDataUsageCollects(collects: ExtensionConfig['privacy']['dataUsage']['collects']): Promise<void> {
    for (const [category, label] of Object.entries(DATA_USAGE_LABELS)) {
      await checkByLabel(this.page, label, (collects as string[]).includes(category));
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
