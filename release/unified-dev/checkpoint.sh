#!/usr/bin/env bash
# Local development checkpoint only. No service cutover or remote Git operations.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
mode="${1:---check}"
[[ $# -le 1 && ( "$mode" == --check || "$mode" == --commit ) ]] || exit 2
[[ "$(git branch --show-current)" == feat/bettor-lab-v3 ]]
[[ "$(git rev-parse --short=7 HEAD)" == b84ffa4 ]]
git diff --quiet
git diff --cached --quiet
paths=(
 'release/unified-dev/README.md'
 'release/unified-dev/auth-core.ts'
 'release/unified-dev/auth-guard.ts'
 'release/unified-dev/auth-route.ts'
 'release/unified-dev/auth.test.mjs'
 'release/unified-dev/checkpoint.sh'
 'release/unified-dev/lab-layout.tsx'
 'release/unified-dev/login-page.tsx'
 'release/unified-dev/performance-panel.tsx'
 'release/unified-dev/performance-view.test.mjs'
 'release/unified-dev/performance-view.ts'
 'release/unified-dev/player-avatar.tsx'
 'release/unified-dev/player-image.test.mjs'
 'release/unified-dev/player-image.ts'
 'release/unified-dev/presentation.py'
 'release/unified-dev/preview.sh'
 'release/unified-dev/research-layout.tsx'
 'release/unified-dev/reset-owner.py'
 'release/unified-dev/shadow-components.tsx'
 'release/unified-dev/shadow-view.test.mjs'
 'release/unified-dev/shadow-view.ts'
 'release/unified-dev/smoke.mjs'
 'release/unified-dev/stage.py'
 'release/unified-dev/workspace-nav.tsx'
)
expected=$(printf '%s\n' "${paths[@]}" | LC_ALL=C sort)
check_paths(){
 actual=$(git ls-files --others --exclude-standard | LC_ALL=C sort)
 [[ "$actual" == "$expected" ]] || { echo "Unexpected untracked paths";diff -u <(printf '%s\n' "$expected") <(printf '%s\n' "$actual") || true;exit 1; }
 for f in "${paths[@]}";do [[ -f "$f" && ! -L "$f" ]];done
 git diff --quiet
 git diff --cached --quiet
}
check_paths
before=$(sha256sum -- "${paths[@]}")
# Build and run isolated candidate tests only. No live container replacement.
bash release/unified-dev/preview.sh --check
check_paths
[[ "$before" == "$(sha256sum -- "${paths[@]}")" ]] || { echo "Sources changed during verification";exit 1; }
echo "Verified ${#paths[@]} explicit development paths."
if [[ "$mode" == --check ]];then echo "Check only; no commit.";exit 0;fi
git add -- "${paths[@]}"
[[ "$(git diff --cached --name-only | LC_ALL=C sort)" == "$expected" ]]
git diff --cached --check
git commit -m "Checkpoint unified Sports Picker development preview"
git status --short
git log -1 --oneline
echo "Local checkpoint only; no push, merge or deployment."
