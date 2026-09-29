import type { Page } from 'playwright';
import { fillByLabel, selectByLabel, setFileByDropzoneLabel } from './fieldHelpers.js';

export class StoreListingTab {
  constructor(private readonly page: Page) {}

  async fillDescription(text: string): Promise<void> {
    await fillByLabel(this.page, '説明', text);
  }

  async selectCategory(category: string): Promise<void> {
    await selectByLabel(this.page, 'カテゴリ', category);
  }

  async setIcon(filePath: string): Promise<void> {
    await setFileByDropzoneLabel(this.page, 'ショップ アイコン', filePath);
  }

  async setPromoVideoUrl(url: string): Promise<void> {
    await fillByLabel(this.page, '全言語向けプロモーション動画', url);
  }

  /**
   * ローカライズ版スクリーンショット(現在編集中のロケール用)への投入。
   * 「全言語向けスクリーンショット」欄と区別するため、見出し文字列を完全一致に近い形で指定する。
   * 最大5枚。既存の枚数を考慮せず追加していくため、呼び出し側で順序を管理すること。
   */
  async addScreenshots(filePaths: string[]): Promise<void> {
    for (const filePath of filePaths) {
      await setFileByDropzoneLabel(this.page, 'ローカライズ版スクリーンショット', filePath);
      await this.page.waitForTimeout(1000);
    }
  }

  async setPromoTileSmall(filePath: string): Promise<void> {
    await setFileByDropzoneLabel(this.page, 'プロモーション タイル', filePath);
  }

  async setMarqueeTile(filePath: string): Promise<void> {
    await setFileByDropzoneLabel(this.page, 'マーキー プロモーション タイル', filePath);
  }

  async fillWebsiteUrl(url: string): Promise<void> {
    await fillByLabel(this.page, 'ホームページ URL', url);
  }

  async fillSupportUrl(url: string): Promise<void> {
    await fillByLabel(this.page, 'サポート URL', url);
  }

  /**
   * 「編集中の言語」コンボボックスでロケールを切り替える。
   * 選択肢は拡張機能パッケージの _locales に既に存在する言語のみ表示される
   * (このダッシュボードから新規言語を追加するUIはない。2026-09-29 実機確認)。
   * data-value 属性がロケールコード(en/ja/es/fr/zh-CN 等)と一致するため、
   * 表示テキスト(「日本語 – ja」等)ではなく data-value で選択する。
   */
  async switchToLocale(locale: string): Promise<void> {
    const combobox = this.page.locator('[role="combobox"]').filter({ hasText: '言語' }).first();
    await combobox.click();

    const option = this.page.locator(`[role="option"][data-value="${locale}"]`);
    if ((await option.count()) === 0) {
      throw new Error(
        `言語セレクタに "${locale}" の選択肢が見つかりません。拡張機能パッケージの _locales に ${locale} が含まれているか確認してください。`,
      );
    }
    await option.first().click();
    await this.page.waitForTimeout(1500);
  }
}
