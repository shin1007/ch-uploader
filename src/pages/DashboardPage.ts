import type { Page } from 'playwright';
import { clickFileSelectButton } from './fieldHelpers.js';

const DEVCONSOLE_URL = 'https://chrome.google.com/webstore/devconsole';
const ITEM_EDIT_URL_PATTERN = /\/devconsole\/([^/]+)\/([^/]+)\/edit/;

const TAB_LABELS = {
  status: 'ステータス',
  package: 'パッケージ',
  storeListing: 'ストアの掲載情報',
  privacy: 'プライバシー',
  distribution: '販売地域',
} as const;

export type TabName = keyof typeof TAB_LABELS;

/**
 * アイテム一覧・詳細ページへの遷移とタブ切り替えを担うPage Object。
 * セレクタの直書きはここに閉じ込め、steps/ 側からはメソッド呼び出しのみで完結させる。
 */
export class DashboardPage {
  constructor(private readonly page: Page) {}

  async gotoList(): Promise<void> {
    await this.page.goto(DEVCONSOLE_URL, { waitUntil: 'domcontentloaded' });
    await this.page.waitForTimeout(2000);
  }

  /**
   * 既存アイテムの編集画面を開く。
   * 一覧ページのリンクhrefにextensionId(32文字)が含まれる前提で検索する。
   * 見つからない場合は「アイテム名での検索」にフォールバックする。
   */
  async openItemById(extensionId: string, fallbackName?: string): Promise<void> {
    await this.gotoList();

    const byHref = this.page.locator(`a[href*="${extensionId}"]`).first();
    if (await byHref.count()) {
      await byHref.click();
    } else if (fallbackName) {
      await this.page.getByText(fallbackName, { exact: false }).first().click();
    } else {
      throw new Error(
        `アイテム(id=${extensionId})が一覧に見つかりませんでした。extensionIdを確認するか、fallbackNameを指定してください。`,
      );
    }
    await this.page.waitForTimeout(2000);
  }

  /**
   * 新規アイテムを作成する(「新しいアイテム」ボタン→zipアップロード)。
   * 実UIでの遷移フローは未検証(CLAUDE.md「未確定事項」参照)。作成後のURLが
   * `/devconsole/<publisherId>/<itemId>/edit` になる前提でextensionIdを抽出する。
   * この前提が崩れている場合はエラーになるので、selector変更時と同様に
   * playwright codegen で実際のフローを確認しPage Object側を修正すること。
   */
  async createNewItem(zipPath: string): Promise<string> {
    await this.gotoList();

    await this.page.getByText('新しいアイテム', { exact: false }).click();
    await this.page.waitForTimeout(1000);
    await clickFileSelectButton(this.page, zipPath);

    await this.page.waitForURL((url) => ITEM_EDIT_URL_PATTERN.test(url.toString()), {
      timeout: 60_000,
    });
    await this.page.waitForTimeout(2000);

    const match = this.page.url().match(ITEM_EDIT_URL_PATTERN);
    if (!match) {
      throw new Error(`新規アイテム作成後のURLからextensionIdを抽出できませんでした: ${this.page.url()}`);
    }
    return match[2];
  }

  async switchTab(tab: TabName): Promise<void> {
    const label = TAB_LABELS[tab];
    await this.page.getByText(label, { exact: false }).first().click();
    await this.page.waitForTimeout(1500);
  }

  async saveDraft(): Promise<void> {
    await this.page.getByText('下書きとして保存する', { exact: false }).click();
    await this.page.waitForTimeout(1500);
  }

  // 「審査のため送信」(Submit for review)は不可逆な公開操作なので、このツールでは実装しない。
  // 審査に進める際はユーザーがダッシュボード上で手動クリックする。
  // 依頼されてもここに submitForReview() を再追加しないこと(CLAUDE.md の方針)。
}
