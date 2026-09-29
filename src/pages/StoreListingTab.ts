import type { Page } from 'playwright';
import { STORE_CATEGORY_VALUES } from '../config/schema.js';
import { logger } from '../utils/logger.js';
import { fillByLabel, findDropzone, selectByLabel, setFileByDropzoneLabel } from './fieldHelpers.js';

const LOCALIZED_SCREENSHOTS_LABEL = 'ローカライズ版スクリーンショット';
const MAX_SCREENSHOTS = 5;

/**
 * config のロケールキーは _locales のフォルダ名(zh_CN / zh_TW / pt_BR 等、アンダースコア区切り)だが、
 * ダッシュボードの data-value と表示はハイフン区切り(zh-CN 等)。2026-09-29 実機確認。
 */
function toDashboardLocale(locale: string): string {
  return locale.replace(/_/g, '-');
}

export class StoreListingTab {
  constructor(private readonly page: Page) {}

  async fillDescription(text: string): Promise<void> {
    await fillByLabel(this.page, '説明', text);
  }

  async selectCategory(category: string): Promise<void> {
    const value = STORE_CATEGORY_VALUES[category as keyof typeof STORE_CATEGORY_VALUES];
    if (!value) throw new Error(`未知のカテゴリです: ${category}`);
    await selectByLabel(this.page, 'カテゴリ', category, value);
  }

  async setIcon(filePath: string): Promise<void> {
    await setFileByDropzoneLabel(this.page, 'ショップ アイコン', filePath);
  }

  async setPromoVideoUrl(url: string): Promise<void> {
    await fillByLabel(this.page, '全言語向けプロモーション動画', url);
  }

  /**
   * ローカライズ版スクリーンショット(現在編集中のロケール用)の操作。
   * 「全言語向けスクリーンショット」欄とは別物。見出しで区別する。
   * ダッシュボード上にはアップロード日時などの識別情報が無いため、何を残し何を入れ直すかは
   * 呼び出し側(steps/storeListing.ts)が前回アップロードの記録(uploadState)から決める。
   */
  private screenshotZone() {
    return findDropzone(this.page, LOCALIZED_SCREENSHOTS_LABEL);
  }

  private screenshotThumbs() {
    return this.screenshotZone().locator('img[alt^="スクリーンショット"]');
  }

  async countScreenshots(): Promise<number> {
    return this.screenshotThumbs().count();
  }

  /** index 番目(0始まり)のスクリーンショットを削除する。 */
  async deleteScreenshotAt(index: number): Promise<void> {
    const before = await this.countScreenshots();
    if (index < 0 || index >= before) {
      throw new Error(`削除対象のスクリーンショット位置が範囲外です: ${index} (現在 ${before} 枚)`);
    }
    await this.screenshotZone().getByRole('button', { name: /画像を削除/ }).nth(index).click({ timeout: 10_000 });
    // 実機確認: 「この画像を削除してもよろしいですか？」の確認ダイアログが出るので「削除」を押す。
    await this.page
      .locator('[role="dialog"], [role="alertdialog"]')
      .getByRole('button', { name: '削除', exact: true })
      .click();
    // 再描画が終わる(サムネイルが1枚減る)まで待つ。
    for (let i = 0; i < 40 && (await this.countScreenshots()) >= before; i++) {
      await this.page.waitForTimeout(250);
    }
    if ((await this.countScreenshots()) >= before) {
      throw new Error(`スクリーンショットを削除できませんでした (位置 ${index})。`);
    }
  }

  /** 末尾にスクリーンショットを1枚追加し、サムネイルが増えるまで待つ。 */
  async appendScreenshot(filePath: string): Promise<void> {
    const before = await this.countScreenshots();
    if (before >= MAX_SCREENSHOTS) throw new Error(`スクリーンショットは最大 ${MAX_SCREENSHOTS} 枚です`);
    await setFileByDropzoneLabel(this.page, LOCALIZED_SCREENSHOTS_LABEL, filePath);
    // 固定sleepだと遅い回線で次の投入と競合するため、サムネイルが増えるまで待つ。
    const deadline = Date.now() + 60_000;
    while ((await this.countScreenshots()) < before + 1) {
      if (Date.now() > deadline) {
        throw new Error(`スクリーンショットのアップロード完了を確認できませんでした: ${filePath}`);
      }
      await this.page.waitForTimeout(500);
    }
  }

  async setPromoTileSmall(filePath: string): Promise<void> {
    // 見出しは「プロモーション タイル（小）」(実機確認)。「マーキー プロモーション タイル」とは括弧付きの文言で区別する。
    await setFileByDropzoneLabel(this.page, 'プロモーション タイル（小）', filePath);
  }

  async setMarqueeTile(filePath: string): Promise<void> {
    await setFileByDropzoneLabel(this.page, 'マーキー プロモーション タイル', filePath);
  }

  /**
   * 実機確認: 入力できるURL欄は「ホームページ URL」(アイテムのウェブサイトへのリンク)と「サポート URL」の2つ。
   * 「公式 URL」はSearch Console等で確認済みサイトから選ぶコンボボックスで、任意のURLは入力できない。
   */
  async fillHomepageUrl(url: string): Promise<void> {
    await fillByLabel(this.page, 'ホームページ URL', url);
  }

  async fillSupportUrl(url: string): Promise<void> {
    await fillByLabel(this.page, 'サポート URL', url);
  }

  /** 「成人向けコンテンツ」トグル。現在値と一致していれば何もしない。 */
  async setAdultContent(enabled: boolean): Promise<void> {
    const name = '成人向けコンテンツ';
    const toggle = this.page
      .getByRole('switch', { name })
      .or(this.page.getByRole('checkbox', { name }))
      .first();
    const current =
      (await toggle.getAttribute('aria-checked').catch(() => null)) ??
      String(await toggle.isChecked().catch(() => false));
    if ((current === 'true') !== enabled) {
      logger.warn(`成人向けコンテンツを ${current === 'true' ? 'オン' : 'オフ'} → ${enabled ? 'オン' : 'オフ'} に変更しました(config の adultContent に合わせています)。`);
      await toggle.click();
    }
  }

  /**
   * 実機確認: デフォルト言語を選ぶ独立したセレクトは無い。「言語」コンボボックスに現在の言語が
   * 「日本語 – ja （デフォルト)」のように表示され、デフォルトはパッケージのmanifest(default_locale)で決まる。
   * config の defaultLocale がそれと食い違っていたら、設定を進める前にエラーにする。
   */
  async assertDefaultLocale(configLocale: string): Promise<void> {
    const locale = toDashboardLocale(configLocale);
    const combobox = this.page.locator('[role="combobox"]').filter({ hasText: '言語' }).first();
    const text = ((await combobox.textContent()) ?? '').replace(/\s+/g, ' ');
    if (!new RegExp(String.raw`[–-]\s*${locale}\s*[（(]デフォルト`).test(text)) {
      throw new Error(
        `config の defaultLocale (${locale}) がダッシュボードのデフォルト言語 (${text.trim()}) と一致しません。パッケージの manifest.json の default_locale と揃えてください。`,
      );
    }
  }

  /**
   * 「編集中の言語」コンボボックスでロケールを切り替える。
   * 選択肢は拡張機能パッケージの _locales に既に存在する言語のみ表示される
   * (このダッシュボードから新規言語を追加するUIはない。2026-09-29 実機確認)。
   * data-value 属性がロケールコード(en/ja/es/fr/zh-CN 等)と一致するため、
   * 表示テキスト(「日本語 – ja」等)ではなく data-value で選択する。
   */
  async switchToLocale(configLocale: string): Promise<void> {
    const locale = toDashboardLocale(configLocale);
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
