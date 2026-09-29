import { appendFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { format } from 'node:util';

const prefix = (level: string) => `[${new Date().toISOString()}] [${level}]`;

/** 実行中に出た警告。最後にまとめて表示し、ログに埋もれて見落とされないようにする。 */
const warnings: string[] = [];

/** 実行ログの出力先(startFileLog 後のみ)。コンソールと同じ内容を追記する。 */
let logFile: string | undefined;
const MAX_LOG_FILES = 30;

function toFile(level: string, msg: string, rest: unknown[]): void {
  if (!logFile) return;
  try {
    // Error は stack まで、オブジェクトは展開して残す(コンソール表示と同じ整形)
    appendFileSync(logFile, `${prefix(level)} ${format(msg, ...rest)}\n`, 'utf-8');
  } catch {
    // ログ書き込みの失敗で本処理を止めない
  }
}

export const logger = {
  info: (msg: string, ...rest: unknown[]) => {
    console.log(prefix('INFO'), msg, ...rest);
    toFile('INFO', msg, rest);
  },
  warn: (msg: string, ...rest: unknown[]) => {
    warnings.push(msg);
    console.warn(prefix('WARN'), msg, ...rest);
    toFile('WARN', msg, rest);
  },
  error: (msg: string, ...rest: unknown[]) => {
    console.error(prefix('ERROR'), msg, ...rest);
    toFile('ERROR', msg, rest);
  },
  getWarnings: (): readonly string[] => warnings,

  /**
   * 実行ログを dir 配下に `run-<日時>.log` として残し始める(古いものは MAX_LOG_FILES 件まで残して削除)。
   * dir は .gitignore 対象にすること。実データ(拡張機能の説明文やダッシュボードの画面)を含みうる。
   * ログ出力に失敗しても本処理は続行する。戻り値はログファイルのパス(失敗時 undefined)。
   */
  startFileLog: (dir: string): string | undefined => {
    try {
      mkdirSync(dir, { recursive: true });
      const stamp = new Date().toISOString().replace(/[:.]/g, '-');
      logFile = join(dir, `run-${stamp}.log`);
      const old = readdirSync(dir).filter((f) => /^run-.*\.log$/.test(f)).sort();
      for (const f of old.slice(0, Math.max(0, old.length + 1 - MAX_LOG_FILES))) {
        rmSync(join(dir, f), { force: true });
      }
      return logFile;
    } catch {
      logFile = undefined;
      return undefined;
    }
  },
  getLogFilePath: (): string | undefined => logFile,

  /** 実行終了時に呼ぶ。警告があれば目立つ形で再掲する(利用者=人間/AIエージェントに伝える責務がある)。 */
  printWarningSummary: () => {
    if (warnings.length === 0) return;
    const lines = [
      '',
      `==== 要確認: 警告が ${warnings.length} 件ありました(処理は完了していますが、ダッシュボードで確認してください) ====`,
      ...warnings.map((w, i) => `  ${i + 1}. ${w}`),
      ...(logFile ? [`  詳細ログ: ${logFile}`] : []),
      '',
    ];
    lines.forEach((l) => console.warn(l));
    if (logFile) {
      try {
        appendFileSync(logFile, lines.join('\n') + '\n', 'utf-8');
      } catch {
        // 無視
      }
    }
  },
};
