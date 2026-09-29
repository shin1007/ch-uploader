import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * 前回アップロードしたスクリーンショットの内容ハッシュ(SHA-256)の記録。
 * ダッシュボード上には画像の識別情報が無いため、config と同じかどうかを判定するためにこちらで覚えておく。
 * 更新日時ではなく内容ハッシュを使う理由: git checkout / コピーで mtime は変わるため。
 * 置き場所は入稿データ(config.yaml)と同じディレクトリ。拡張機能リポジトリ側でコミットしてよい。
 */
export const STATE_FILE_NAME = '.ch-uploader-state.json';

export interface UploadState {
  version: 1;
  /** extensionId → ロケール → スクリーンショットのハッシュ(ダッシュボード上の並び順) */
  items: Record<string, ItemState>;
}

export interface FieldRecord {
  /** 最後に反映した内容のハッシュ */
  hash: string;
  /** 内容が変わった(または初めて反映した)日時。ISO 8601 */
  appliedAt: string;
}

export interface ItemState {
  screenshots: Record<string, string[]>;
  /**
   * 項目キー(例: `privacy.singlePurpose` / `storeListing.locale.ja.description`)→ 最後に反映した内容の記録。
   * 古い記録ファイルには無いので省略可。
   */
  fields?: Record<string, FieldRecord>;
}

export function hashFile(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

export function hashString(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export function loadState(baseDir: string): UploadState {
  const path = join(baseDir, STATE_FILE_NAME);
  if (!existsSync(path)) return { version: 1, items: {} };
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf-8'));
    if (parsed?.version === 1 && parsed.items && typeof parsed.items === 'object') return parsed as UploadState;
  } catch {
    // 壊れた記録は「無い」扱い(全置換にフォールバックするだけで安全側)
  }
  return { version: 1, items: {} };
}

export function saveState(baseDir: string, state: UploadState): void {
  writeFileSync(join(baseDir, STATE_FILE_NAME), JSON.stringify(state, null, 2) + '\n', 'utf-8');
}

export function getScreenshotHashes(state: UploadState, extensionId: string, locale: string): string[] | undefined {
  return state.items[extensionId]?.screenshots[locale];
}

export function setScreenshotHashes(state: UploadState, extensionId: string, locale: string, hashes: string[]): void {
  const item = (state.items[extensionId] ??= { screenshots: {} });
  item.screenshots[locale] = hashes;
}

/** 記録を「不明」に戻す。ダッシュボードを変更する前に呼び、途中失敗しても古い記録を信じないようにする。 */
export function clearScreenshotHashes(state: UploadState, extensionId: string, locale: string): void {
  delete state.items[extensionId]?.screenshots[locale];
}

export type ScreenshotPlan =
  | { mode: 'skip' }
  /** 先頭 keep 枚は残し、それ以降を削除して desired[keep..] を追加する */
  | { mode: 'incremental'; keep: number }
  | { mode: 'full'; reason: string };

/**
 * ダッシュボード上の現状(記録 known)と望ましい状態 desired から、最小の操作を決める。
 * 記録が無い/ダッシュボードの実際の枚数と食い違う場合は、手動編集などで現状が不明とみなして全置換する。
 * 順序が変わった場合は、最初に食い違った位置から後ろを入れ直す。
 */
export function planScreenshotSync(
  known: readonly string[] | undefined,
  dashboardCount: number,
  desired: readonly string[],
  force = false,
): ScreenshotPlan {
  if (force) return { mode: 'full', reason: '--reset-screenshots が指定されたため' };
  if (!known) return { mode: 'full', reason: '前回のアップロード記録が無いため' };
  if (known.length !== dashboardCount) {
    return { mode: 'full', reason: `記録(${known.length}枚)とダッシュボード(${dashboardCount}枚)の枚数が一致しないため` };
  }
  let keep = 0;
  while (keep < known.length && keep < desired.length && known[keep] === desired[keep]) keep++;
  if (keep === known.length && keep === desired.length) return { mode: 'skip' };
  return { mode: 'incremental', keep };
}

export type FieldStatus = 'new' | 'changed' | 'unchanged';

/**
 * 反映に成功した項目の内容ハッシュを記録する。内容が前回と同じなら appliedAt は据え置く
 * (再実行しても日時が動かず、入稿データ側リポジトリの差分ノイズにならない)。
 * ダッシュボードに実際に反映(下書き保存の成功)が確認できた後にだけ呼ぶこと。
 */
export function applyFieldRecords(
  state: UploadState,
  extensionId: string,
  entries: Readonly<Record<string, string>>,
  now: Date = new Date(),
): Record<string, FieldStatus> {
  const item = (state.items[extensionId] ??= { screenshots: {} });
  const fields = (item.fields ??= {});
  const result: Record<string, FieldStatus> = {};
  for (const [key, hash] of Object.entries(entries)) {
    const prev = fields[key];
    if (prev && prev.hash === hash) {
      result[key] = 'unchanged';
      continue;
    }
    fields[key] = { hash, appliedAt: now.toISOString() };
    result[key] = prev ? 'changed' : 'new';
  }
  return result;
}
