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
tag="${SPORTS_RELEASE_TAG:-sports-picker-research:release-1}"
if [[ "${1:-}" == "--public" ]]; then
    rm -rf "$stage/src/app/api"
    cp "$release/public-layout.tsx" "$stage/src/app/layout.tsx"
    cp "$release/public-saved.tsx" "$stage/src/app/research-preview/saved/page.tsx"
    python3 - "$stage" <<'INNER'
from pathlib import Path
import sys
root=Path(sys.argv[1])
p=root/"src/app/research-preview/prices/page.tsx"
s=p.read_text()
start=s.index(' <details className="mt-4"><summary className="cursor-pointer font-semibold text-sm">{chosen?"Raw captured prices')
end=s.index('</details></section>}',start)
s=s[:start]+s[end+len('</details>'):]
s=s.replace("Private research snapshot from PropLine.","Research snapshot from PropLine.")
p.write_text(s)
p=root/"src/app/research-preview/page.tsx"
p.write_text(p.read_text().replace("Private staging · descriptive research","Descriptive research"))
p=root/"src/app/research-preview/layout.tsx"
p.write_text(p.read_text().replace("Private research navigation","Research navigation"))
INNER
    tag="${SPORTS_RELEASE_TAG:-sports-picker-research:public-1}"
fi
docker build -t "$tag" "$stage"
