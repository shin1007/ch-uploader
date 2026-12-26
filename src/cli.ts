import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectPreflightProblems } from './config/preflight.js';
import { loadConfig, persistExtensionId, resolveAssetPath } from './config/loadConfig.js';
import { loadBrowserConfigFromEnv, launchBrowser } from './browser/launch.js';
import { ensureLoggedIn } from './browser/ensureLoggedIn.js';
import { DashboardPage } from './pages/DashboardPage.js';
import { runPrivacyStep } from './steps/privacy.js';
import { runStoreListingStep } from './steps/storeListing.js';
import { recordPackageApplied, runPackageUploadStep } from './steps/packageUpload.js';
import { logger } from './utils/logger.js';

/** 実行ログ・失敗時のスクリーンショット/DOMの保存先。ch-uploader リポジトリ直下の logs/(.gitignore 対象) */
const LOG_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'logs');

type StepName = 'privacy' | 'storeListing' | 'package';
const ALL_STEPS: StepName[] = ['privacy', 'storeListing', 'package'];

const USAGE = [
  '使い方: npm run upload -- <config.yaml または それを含むディレクトリのパス> [--only=privacy,storeListing,package] [--reset-screenshots] [--close]',
  '',
  '  --reset-screenshots: スクリーンショットを差分更新せず、全削除してから入れ直す(記録とダッシュボードがずれたとき用)。',
  '  (既定) 入力が終わってもブラウザを閉じず、ユーザーがブラウザを閉じるまでコマンドが待機する(失敗時も同様)。',
  '  --close: 終了時にブラウザを自動で閉じる。入稿後に画面を閉じないのが仕様のため、通常は付けない(確認のため画面を残す)。',
  '',
  '  入稿データ(config.yaml / package.zip / assets/)は拡張機能本体のリポジトリ側に置く。',
  '  このツールにはそのパスを渡すだけでよい。相対パスはカレントディレクトリから解決する。',
  '',
  '  このツールは「下書きとして保存する」までしか行わない。「審査のため送信」はダッシュボードで手動操作する。',
  '',
  '  例: npm run upload -- ../my-extension/store',
  '      npm run upload -- "C:/repos/my-extension/store/config.yaml" --only=storeListing',
].join('\n');

interface CliArgs {
  /** config.yaml のパス、もしくは config.yaml を含むディレクトリのパス */
  configTarget: string;
  steps: Set<StepName>;
  /** スクリーンショットを差分更新せず、全削除→入れ直しする */
  resetScreenshots: boolean;
  /** true なら終了時にブラウザを自動で閉じる。false(既定)ならユーザーが閉じるまで待つ */
  closeBrowser: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  const isStep = (s: string): s is StepName => (ALL_STEPS as string[]).includes(s);
  const positional: string[] = [];
  let requested: string[] | undefined;
  let resetScreenshots = false;
  let closeBrowser = false;

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--only=')) {
      requested = a.slice('--only='.length).split(',').filter(Boolean);
    } else if (a === '--only') {
      // cmd.exe は引用符なしの `=` と `,` で引数を分割するため、bin/ch-upload.cmd 経由だと
      // `--only=privacy,storeListing` が `--only privacy storeListing` の形で届く。それも受け付ける。
      requested = [];
      while (i + 1 < argv.length && isStep(argv[i + 1])) {
        requested.push(argv[++i]);
      }
    } else if (a === '--reset-screenshots') {
      resetScreenshots = true;
    } else if (a === '--close') {
      closeBrowser = true;
    } else if (a.startsWith('--')) {
      throw new Error(`未知のオプションです: ${a}\n\n${USAGE}`);
    } else {
      positional.push(a);
    }
  }

  const [configTarget, ...extra] = positional;
  if (!configTarget) {
    throw new Error(USAGE);
  }
  if (extra.length > 0) {
    throw new Error(`解釈できない引数があります: ${extra.join(' ')}\n\n${USAGE}`);
  }

  const list = requested ?? ALL_STEPS;
  const invalid = list.filter((s) => !isStep(s));
  if (list.length === 0 || invalid.length > 0) {
    throw new Error(
      `--only に無効なステップがあります${invalid.length ? `: ${invalid.join(',')}` : ''}。指定可能: ${ALL_STEPS.join(',')}`,
    );
  }

  return { configTarget, steps: new Set(list.filter(isStep)), resetScreenshots, closeBrowser };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const logPath = logger.startFileLog(LOG_DIR);
  if (logPath) logger.info(`実行ログ: ${logPath}`);
  logger.info(`引数: ${process.argv.slice(2).join(' ')}`);
  const loaded = loadConfig(args.configTarget);
  logger.info(`入稿データ: ${loaded.configPath}`);

  // ダッシュボードに触る前にローカルで検証する(スクショ全削除後に失敗して空になるのを避ける)
  const problems = collectPreflightProblems(loaded, args.steps);
  if (problems.length > 0) {
    throw new Error(`入稿データに問題があります(ダッシュボードは未操作):\n- ${problems.join('\n- ')}`);
  }

  const browserConfig = loadBrowserConfigFromEnv();
  const context = await launchBrowser(browserConfig);
  const page = context.pages()[0] ?? (await context.newPage());

  try {
    await ensureLoggedIn(page);

    const dashboard = new DashboardPage(page);

    if (!loaded.config.extensionId) {
      logger.info('extensionId が未設定のため、新しいアイテムとして作成します。');
      const zipPath = resolveAssetPath(loaded, loaded.config.package.zip);
      const extensionId = await dashboard.createNewItem(zipPath);
      loaded.config.extensionId = extensionId;
      try {
        persistExtensionId(loaded.configPath, extensionId);
      } catch (err) {
        // 書き戻し失敗を放置すると再実行で重複アイテムが作られるため、IDを必ず表示する。
        logger.error(`アイテムは作成済みですが extensionId の書き戻しに失敗しました。手動で ${loaded.configPath} に extensionId: "${extensionId}" を追記してください。`);
        throw err;
      }
      logger.info(`新規アイテムを作成しました (extensionId=${extensionId})。${loaded.configPath} に書き戻しました。`);
      // 作成時にパッケージは既にアップロード済みなので、このまま実行するpackageステップはスキップする
      args.steps.delete('package');
      recordPackageApplied(loaded);
    } else {
      await dashboard.openItemById(loaded.config.extensionId);
    }

    // 「権限が必要な理由」の入力欄はアップロード済みmanifestの権限から動的に生成されるため、
    // 権限を追加した更新でも欄が存在するよう、パッケージのアップロードを最初に行う。
    if (args.steps.has('package')) {
      await runPackageUploadStep(page, loaded);
    }
    if (args.steps.has('privacy')) {
      await runPrivacyStep(page, loaded);
    }
    if (args.steps.has('storeListing')) {
      await runStoreListingStep(page, loaded, { resetScreenshots: args.resetScreenshots });
    }

    // 入力後の保存は各stepが「下書きとして保存する」で行う。
    // 「審査のため送信」はツールでは実行しない — 公開審査に進めるのはユーザーの手動操作。
    logger.info('入力完了(下書き保存のみ)。審査に出す場合はダッシュボードで「審査のため送信」を手動クリックしてください。');
    logger.printWarningSummary();
    if (!args.closeBrowser) {
      // クリックはしない。ボタンが画面内に見える位置までスクロールするだけ。
      try {
        const submit = page.getByRole('button', { name: /審査のため送信|Submit for review/ }).first();
        await submit.scrollIntoViewIfNeeded({ timeout: 10_000 });
        logger.info('「審査のため送信」ボタンを画面内に表示しました(クリックはしていません)。');
      } catch {
        logger.warn('「審査のため送信」ボタンが見つからなかったため、スクロールしませんでした。');
      }
    }
  } catch (err) {
    // UI変更などで失敗したとき、どの画面で止まったか・DOMがどうなっていたかを、ログと同じ logs/ に残す
    // (セレクタ修正の手がかりにする。実データを含むので logs/ は .gitignore 対象)
    const base = join(LOG_DIR, `failure-${Date.now()}`);
    try {
      await page.screenshot({ path: `${base}.png` });
      logger.error(`失敗時点の画面を保存しました: ${base}.png (URL: ${page.url()})`);
    } catch {
      // 画面が取れなくても元のエラーを優先する
    }
    try {
      writeFileSync(`${base}.html`, await page.content(), 'utf-8');
      logger.error(`失敗時点のDOMを保存しました: ${base}.html`);
    } catch {
      // 同上
    }
    logger.printWarningSummary();
    throw err;
  } finally {
    if (!args.closeBrowser) {
      // Playwright が起動したブラウザは、このプロセスが終わると一緒に閉じてしまう。
      // 開いたままにするため、ユーザーがブラウザを閉じるまでプロセスを待機させる。
      logger.info('ブラウザを開いたままにします。確認が終わったらブラウザを閉じてください(閉じるとコマンドが終了します)。自動で閉じたい場合は --close を指定します。');
      await new Promise<void>((resolve) => context.on('close', () => resolve()));
    } else {
      await context.close();
    }
  }
}

main().catch((err) => {
  logger.error('失敗しました', err);
  process.exit(1);
});
