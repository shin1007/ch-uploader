import 'dotenv/config';
import { loadConfig, persistExtensionId, resolveAssetPath } from './config/loadConfig.js';
import { loadBrowserConfigFromEnv, launchBrowser } from './browser/launch.js';
import { ensureLoggedIn } from './browser/ensureLoggedIn.js';
import { DashboardPage } from './pages/DashboardPage.js';
import { runPrivacyStep } from './steps/privacy.js';
import { runStoreListingStep } from './steps/storeListing.js';
import { runPackageUploadStep } from './steps/packageUpload.js';
import { logger } from './utils/logger.js';

type StepName = 'privacy' | 'storeListing' | 'package';
const ALL_STEPS: StepName[] = ['privacy', 'storeListing', 'package'];

const USAGE = [
  '使い方: npm run upload -- <config.yaml または それを含むディレクトリのパス> [--only=privacy,storeListing,package]',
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
}

function parseArgs(argv: string[]): CliArgs {
  const positional = argv.filter((a) => !a.startsWith('--'));
  const flags = argv.filter((a) => a.startsWith('--'));
  const [configTarget] = positional;
  if (!configTarget) {
    throw new Error(USAGE);
  }

  const onlyArg = flags.find((a) => a.startsWith('--only='));
  const requested = onlyArg ? onlyArg.replace('--only=', '').split(',') : ALL_STEPS;
  const steps = new Set(requested.filter((s): s is StepName => (ALL_STEPS as string[]).includes(s)));
  if (steps.size === 0) {
    throw new Error(`--only に有効なステップがありません。指定可能: ${ALL_STEPS.join(',')}`);
  }

  return { configTarget, steps };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const loaded = loadConfig(args.configTarget);
  logger.info(`入稿データ: ${loaded.configPath}`);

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
      persistExtensionId(loaded.configPath, extensionId);
      logger.info(`新規アイテムを作成しました (extensionId=${extensionId})。${loaded.configPath} に書き戻しました。`);
      // 作成時にパッケージは既にアップロード済みなので、このまま実行するpackageステップはスキップする
      args.steps.delete('package');
    } else {
      await dashboard.openItemById(loaded.config.extensionId);
    }

    if (args.steps.has('privacy')) {
      await runPrivacyStep(page, loaded);
    }
    if (args.steps.has('storeListing')) {
      await runStoreListingStep(page, loaded);
    }
    if (args.steps.has('package')) {
      await runPackageUploadStep(page, loaded);
    }

    // 入力後の保存は各stepが「下書きとして保存する」で行う。
    // 「審査のため送信」はツールでは実行しない — 公開審査に進めるのはユーザーの手動操作。
    logger.info('入力完了(下書き保存のみ)。審査に出す場合はダッシュボードで「審査のため送信」を手動クリックしてください。');
  } finally {
    await context.close();
  }
}

main().catch((err) => {
  logger.error('失敗しました', err);
  process.exit(1);
});
