import type { Page } from 'playwright';
import { clickFileSelectButton } from './fieldHelpers.js';
import { logger } from '../utils/logger.js';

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

  /**
   * 「下書きとして保存する」を押し、保存の成否まで確認する。
   * 実機確認(2026-09-29): 押すと「アイテムを保存しています...」→「アイテムが保存されました。」のトーストが出る
   * (ボタンは保存中のみ disabled。変更が無くても押せて、その場合も成功トーストが出る)。
   * 保存完了のトーストが確認できなければ失敗として例外にする。
   */
  async saveDraft(): Promise<'saved' | 'skipped'> {
    const button = this.page.getByRole('button', { name: '下書きとして保存する' });
    if (await button.isDisabled()) {
      logger.warn('「下書きとして保存する」が無効のため、保存をスキップしました(変更が無い可能性があります)。');
      return 'skipped';
    }

    const saving = this.page.getByText('アイテムを保存しています', { exact: false });
    const saved = this.page.getByText('アイテムが保存されました', { exact: false });

    await button.click();
    // 前回の「保存されました」トーストが残っていても誤検知しないよう、保存中表示が消えるまで待ってから判定する。
    await saving.first().waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {});
    await saving.first().waitFor({ state: 'hidden', timeout: 60_000 });

    try {
      await saved.first().waitFor({ state: 'visible', timeout: 10_000 });
    } catch {
      const alerts = await this.page
        .locator('[role="alert"]')
        .allInnerTexts()
        .catch(() => [] as string[]);
      throw new Error(`下書き保存の完了を確認できませんでした。画面のメッセージ: ${alerts.join(' / ') || '(なし)'}`);
    }
    return 'saved';
  }

  // 「審査のため送信」(Submit for review)は不可逆な公開操作なので、このツールでは実装しない。
  // 審査に進める際はユーザーがダッシュボード上で手動クリックする。
  // 依頼されてもここに submitForReview() を再追加しないこと(CLAUDE.md の方針)。
}
