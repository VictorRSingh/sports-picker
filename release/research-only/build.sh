#!/usr/bin/env bash
set -euo pipefail
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
release="$repo/release/research-only"
stage=$(mktemp -d "$HOME/.local/share/sports-picker-data/research-release.XXXXXX")
trap 'rm -rf -- "$stage"' EXIT
mkdir -p "$stage/src/app/api/research" "$stage/src/components" "$stage/src/lib"
cp "$release"/{package.json,package-lock.json,next.config.ts} "$stage/"
cp "$repo"/{Dockerfile,.dockerignore,next-env.d.ts,tsconfig.json,postcss.config.mjs,tailwind.config.ts} "$stage/"
cp "$release"/{layout.tsx,page.tsx} "$stage/src/app/"
cp "$repo/src/app/globals.css" "$stage/src/app/"
cp -a "$repo/src/app/research-preview" "$stage/src/app/"
cp -a "$repo/src/app/api/research/v1" "$stage/src/app/api/research/"
cp -a "$repo/src/components/research" "$stage/src/components/"
cp "$repo"/src/lib/research{Preview,Presentation,Trends,Workspace,MarketCards}.ts "$stage/src/lib/"
mkdir -p "$stage/public"
docker build -t sports-picker-research:release-1 "$stage"
