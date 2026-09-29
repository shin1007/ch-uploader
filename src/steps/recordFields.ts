import type { LoadedConfig } from '../config/loadConfig.js';
import { applyFieldRecords, loadState, saveState } from '../config/uploadState.js';
import { logger } from '../utils/logger.js';

/**
 * 反映に成功した項目を .ch-uploader-state.json に記録し、今回変わった項目 / 変わらなかった項目を表示する。
 * 下書き保存の成功が確認できた後にだけ呼ぶ。
 */
export function recordAppliedFields(loaded: LoadedConfig, label: string, entries: Record<string, string>): void {
  const extensionId = loaded.config.extensionId;
  if (!extensionId) return;
  const state = loadState(loaded.baseDir);
  const result = applyFieldRecords(state, extensionId, entries);
  saveState(loaded.baseDir, state);

  const changed = Object.entries(result).filter(([, status]) => status !== 'unchanged');
  const unchanged = Object.keys(result).length - changed.length;
  logger.info(`${label}: 変更 ${changed.length} 件 / 変更なし ${unchanged} 件`);
  for (const [key, status] of changed) {
    logger.info(`  ${status === 'new' ? '新規' : '変更'}: ${key}`);
  }
}
