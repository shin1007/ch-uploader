#!/usr/bin/env bash
# ch-uploader を「拡張機能リポジトリ側」から直接叩くためのランチャー(bash/WSL用)。
# ch-upload.cmd と同じ役割: 自分の場所から ch-uploader のルートを特定して cd する。
set -euo pipefail

if [ "$#" -lt 1 ]; then
  echo "使い方: ch-upload.sh <config.yaml または それを含むディレクトリ> [--only=privacy,storeListing,package]" >&2
  exit 1
fi

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# 第1引数を呼び出し元のカレントディレクトリ基準で絶対パスに解決する(cd前に行う)
target="$1"
shift
case "$target" in
  /* | [A-Za-z]:[/\]*) ;;
  *) target="$(cd "$(dirname "$target")" && pwd)/$(basename "$target")" ;;
esac

cd "$repo"
exec npm run --silent upload -- "$target" "$@"
