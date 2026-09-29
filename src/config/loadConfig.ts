import { readFileSync, existsSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import yaml from 'js-yaml';
import { ExtensionConfigSchema, type ExtensionConfig } from './schema.js';

export interface LoadedConfig {
  config: ExtensionConfig;
  /** config.yaml が置かれているディレクトリ。相対パスの解決に使う */
  baseDir: string;
  /** 読み込んだ config.yaml の絶対パス。extensionId の書き戻し先 */
  configPath: string;
}

/**
 * 入稿データは拡張機能本体のリポジトリ側に置かれる前提。
 * 引数には config.yaml のパス、もしくは config.yaml を含むディレクトリのパス
 * (拡張機能リポジトリのルート、または その中の store/ など) を渡す。
 * 相対パスはこのツールの実行時カレントディレクトリから解決する。
 */
export function resolveConfigPath(target: string): string {
  const abs = resolve(target);
  if (!existsSync(abs)) {
    throw new Error(`指定されたパスが存在しません: ${abs}`);
  }
  const configPath = statSync(abs).isDirectory() ? join(abs, 'config.yaml') : abs;
  if (!existsSync(configPath)) {
    throw new Error(`config.yaml が見つかりません: ${configPath}`);
  }
  return configPath;
}

/**
 * config.yaml を読み込み、バリデーションする。
 * config内のパス項目(icon, screenshots, zip 等)は config.yaml のあるディレクトリからの
 * 相対パスとして解釈する。実際にファイルへ解決したい場合は resolveAssetPath を使う。
 */
export function loadConfig(target: string): LoadedConfig {
  const configPath = resolveConfigPath(target);

  const raw = readFileSync(configPath, 'utf-8');
  const parsed = yaml.load(raw);
  const config = ExtensionConfigSchema.parse(parsed);

  return { config, baseDir: dirname(configPath), configPath };
}

export function resolveAssetPath(loaded: LoadedConfig, relativePath: string): string {
  const path = resolve(loaded.baseDir, relativePath);
  if (!existsSync(path)) {
    throw new Error(`アセットファイルが見つかりません: ${path}`);
  }
  return path;
}

/**
 * 新規アイテム作成直後にダッシュボードが払い出したextensionIdをconfig.yamlへ書き戻す。
 * 次回以降の実行を「既存アイテムの更新」として冪等に扱えるようにするため。
 * 書き戻し先は拡張機能リポジトリ側の config.yaml (LoadedConfig.configPath) であり、
 * この値はその拡張機能リポジトリでバージョン管理してもらう想定。
 * 既にextensionIdが書かれている場合は何もしない(手動編集を上書きしない)。
 * YAMLの再ダンプはコメント・整形が失われるため使わず、1行追記するだけに留める
 * (先頭が `---` のドキュメント開始行なら、その直後に挿入する)。
 */
export function persistExtensionId(configPath: string, extensionId: string): void {
  const raw = readFileSync(configPath, 'utf-8');
  if (/^extensionId:/m.test(raw)) {
    return;
  }
  const line = `extensionId: "${extensionId}"`;
  const withMarker = raw.match(/^(﻿?---[ \t]*\r?\n)/);
  const updated = withMarker
    ? withMarker[1] + line + '\n' + raw.slice(withMarker[1].length)
    : `${line}\n${raw}`;
  writeFileSync(configPath, updated, 'utf-8');
}
