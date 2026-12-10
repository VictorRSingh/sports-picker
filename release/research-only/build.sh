#!/usr/bin/env bash
# Build a new research-only candidate, never start or replace a production service.
set -euo pipefail
umask 077
repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
release="$repo/release/research-only"
case "${1:---private}" in
    --public) mode=public ;;
    --private) mode=private ;;
    *) echo "Usage: bash release/research-only/build.sh [--private|--public]" >&2; exit 2 ;;
esac
[[ $# -le 1 ]]
stage=$(mktemp -d "${TMPDIR:-/tmp}/sports-research-release.XXXXXX")
trap 'rm -rf -- "$stage"' EXIT
manifest=$(python3 "$release/stage.py" "$stage" --mode "$mode")
digest=$(python3 -c 'import json,sys; print(json.load(sys.stdin)["sha256"])' <<< "$manifest")
# Content-derived, distinct candidate tags: do not overwrite running release tags.
tag="sports-picker-research:cp8-$mode-${digest:0:16}"
echo "Candidate source: $manifest"
docker build --label "sports-picker.release.mode=$mode" --label "sports-picker.release.source-sha256=$digest" -t "$tag" "$stage"
echo "Candidate built: $tag"
docker image inspect "$tag" --format 'Image ID: {{.Id}}'
echo "No deployment performed."
