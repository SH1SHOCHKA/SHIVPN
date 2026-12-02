#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ARCHIVE_DIR="$ROOT/test"
OUT="$ROOT/apps/miniapp/src/sdkhub"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$OUT"
shopt -s nullglob
archives=("$ARCHIVE_DIR"/*.zip)
if [ "${#archives[@]}" -eq 0 ]; then
  echo "No SDKHub component archives found in $ARCHIVE_DIR" >&2
  exit 1
fi

for archive in "${archives[@]}"; do
  name="$(basename "$archive" .zip)"
  work="$TMP/$name"
  mkdir -p "$work"
  unzip -q "$archive" -d "$work"
  source_dir="$work/$name/tma"
  if [ ! -d "$source_dir" ]; then
    echo "Expected $name/tma in $archive; archive layout differs." >&2
    find "$work" -maxdepth 3 -type f -print >&2
    exit 1
  fi
  cp -R "$source_dir/." "$OUT/"
  echo "Extracted $name"
done

echo "SDKHub source merged into $OUT"
find "$OUT/components" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | sort
