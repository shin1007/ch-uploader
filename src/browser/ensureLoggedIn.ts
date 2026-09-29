import type { Page } from 'playwright';

const DEVCONSOLE_URL = 'https://chrome.google.com/webstore/devconsole';

/**
 * デベロッパーダッシュボードに到達できるか確認する。
 * 永続プロファイルを使う前提のため、未ログインの場合は自動ログインを試みず、
 * ユーザーに手動ログインを促して待機する(パスワード等をコードで扱わないため)。
 */
export async function ensureLoggedIn(page: Page): Promise<void> {
  await page.goto(DEVCONSOLE_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(3000);

  const isLoginPage = page.url().includes('accounts.google.com');
  if (!isLoginPage) {
    return;
  }

  console.log('未ログインのようです。ブラウザ上で手動でログインしてください(最大5分待機します)…');
  await page.waitForURL((url) => !url.toString().includes('accounts.google.com'), {
    timeout: 5 * 60 * 1000,
  });
  await page.waitForTimeout(2000);
}
