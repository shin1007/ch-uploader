import { chromium, type BrowserContext } from 'playwright';
import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';

export interface BrowserConfig {
  /** ブラウザ本体の実行ファイルパス(例: Brave/Chromeのbrave.exe / chrome.exe) */
  executablePath: string;
  /** 永続プロファイルのディレクトリ(例: "...\\BraveSoftware\\Brave-Browser\\User Data") */
  userDataDir: string;
  headless?: boolean;
}

export function loadBrowserConfigFromEnv(): BrowserConfig {
  const executablePath = process.env.BROWSER_EXECUTABLE_PATH;
  const userDataDir = process.env.BROWSER_PROFILE_DIR;
  if (!executablePath || !userDataDir) {
    throw new Error(
      'BROWSER_EXECUTABLE_PATH / BROWSER_PROFILE_DIR が未設定です。.env.example を参考に .env を作成してください。',
    );
  }
  return { executablePath, userDataDir, headless: false };
}

/**
 * 指定した実行ファイルと同じプロセスが既に起動していないか確認する。
 * 同一プロファイルへ多重接続するとロック競合で起動に失敗するため、事前に検知してユーザーに終了を促す。
 */
function assertBrowserNotRunning(executablePath: string): void {
  const processName = basename(executablePath).replace(/\.exe$/i, '');
  try {
    const output = execFileSync(
      'powershell.exe',
      [
        '-NonInteractive',
        '-Command',
        // Windows PowerShell 5.1では -ErrorAction SilentlyContinue でも
        // プロセスが見つからない場合に呼び出し自体の終了コードが1になるため、
        // try/catchで明示的に握りつぶして正常終了させる(実機確認済み)。
        `try { (Get-Process -Name '${processName}' -ErrorAction Stop | Measure-Object).Count } catch { 0 }`,
      ],
      { encoding: 'utf-8' },
    ).trim();
    const count = Number(output || '0');
    if (count > 0) {
      throw new Error(
        `${processName} が ${count} 個起動中です。プロファイルのロック競合を避けるため、先に全ての${processName}を終了してから再実行してください。`,
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('起動中です')) {
      throw err;
    }
    // プロセス確認自体に失敗した場合は警告のみで続行(環境依存のため致命的にしない)
    console.warn('ブラウザプロセスの起動確認に失敗しました。続行しますが、ロック競合が起きる可能性があります。', err);
  }
}

export async function launchBrowser(config: BrowserConfig): Promise<BrowserContext> {
  assertBrowserNotRunning(config.executablePath);

  const t0 = Date.now();
  console.log(`[launch] ブラウザ起動開始 (タイムアウト60秒): ${config.executablePath}`);
  const ticker = setInterval(
    () => console.log(`[launch] 接続待ち ${Math.round((Date.now() - t0) / 1000)}秒経過`),
    10_000,
  );
  try {
    const ctx = await chromium.launchPersistentContext(config.userDataDir, {
      executablePath: config.executablePath,
      headless: config.headless ?? false,
      viewport: { width: 1400, height: 1000 },
      timeout: 60_000,
    });
    console.log(`[launch] 接続完了 ${Date.now() - t0}ms`);
    return ctx;
  } finally {
    clearInterval(ticker);
  }
}
