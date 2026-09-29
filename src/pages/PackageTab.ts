import type { Page } from 'playwright';
import { clickFileSelectButton } from './fieldHelpers.js';

const UPLOAD_TIMEOUT_MS = 5 * 60 * 1000;

export class PackageTab {
  constructor(private readonly page: Page) {}

  /**
   * 実機確認(2026-09-29、ダミー拡張機能での検証): アップロード成功時、モーダルの
   * プログレスバー("処理しています...")が消えると同時にダッシュボードはパッケージタブから
   * 離れる形でページ全体を遷移させる(URLが `.../edit/package` → `.../edit` に変化し、
   * 「ストアの掲載情報」タブが既定表示になる)。このURL変化を完了シグナルとして待機する。
   *
   * 失敗時(不正なzip等)はこの遷移が起きず、モーダルが開いたまま
   * 「ファイルのアップロード中に問題が発生しました」という見出しと詳細メッセージが表示される
   * ことを実機確認済み。こちらを検知した場合はエラーとして投げる。
   */
  async uploadPackage(zipPath: string): Promise<void> {
    await this.page.getByText('新しいパッケージをアップロード', { exact: false }).click();
    await this.page.waitForTimeout(1000);
    // 小さいzipだとファイル選択直後に遷移が終わりうるため、URLは選択前に控える。
    const startUrl = this.page.url();
    await clickFileSelectButton(this.page, zipPath);
    const errorHeading = this.page.locator('h4', { hasText: 'アップロード中に問題が発生しました' });

    await Promise.race([
      this.page.waitForURL((url) => url.toString() !== startUrl, { timeout: UPLOAD_TIMEOUT_MS }),
      errorHeading.waitFor({ state: 'visible', timeout: UPLOAD_TIMEOUT_MS }),
    ]);

    if (await errorHeading.isVisible().catch(() => false)) {
      // h4(見出し)とul(詳細)は同じ親div配下の兄弟要素なので、2階層上から全文を取得する。
      const errorBox = errorHeading.locator('xpath=../..');
      const detail = (await errorBox.textContent().catch(() => null)) ?? (await errorHeading.textContent());
      throw new Error(`パッケージアップロードに失敗しました: ${detail?.trim()}`);
    }

    await this.page.waitForLoadState('domcontentloaded');
    await this.page.waitForTimeout(1000);

    // アップロード完了後は別タブ(ストアの掲載情報)に遷移しているため、パッケージタブへ戻しておく。
    await this.page.getByText('パッケージ', { exact: false }).first().click();
    await this.page.waitForTimeout(1500);
  }
}
