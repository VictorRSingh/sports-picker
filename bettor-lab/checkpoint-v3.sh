#!/usr/bin/env bash
# Explicit local checkpoint; never push, merge, deploy or alter a scheduler.
set -Eeuo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
mode="${1:---check}"
[[ $# -le 1 && ( "$mode" == --check || "$mode" == --commit ) ]] || { echo 'Usage: bash bettor-lab/checkpoint-v3.sh [--check|--commit]'; exit 2; }
[[ "$(git branch --show-current)" == feat/bettor-lab-v3 ]] || { echo 'Wrong branch; no changes staged'; exit 1; }
[[ "$(git rev-parse --short=7 HEAD)" == 003b3a3 ]] || { echo 'Unexpected base commit; review before continuing'; exit 1; }
git diff --cached --quiet || { echo 'Preexisting staged changes; no changes staged'; exit 1; }
paths=(
  '.gitignore'
  'bettor-lab/.gitignore'
  'bettor-lab/checkpoint-v3.sh'
  'bettor-lab/deploy-shadow-preview.sh'
  'bettor-lab/v3-chronological-validation.py'
  'bettor-lab/v3-chronological-validation.test.py'
  'bettor-lab/v3-dashboard.test.mjs'
  'bettor-lab/v3-deploy.test.mjs'
  'bettor-lab/v3-dnp-boxscore.py'
  'bettor-lab/v3-dnp-boxscore.test.py'
  'bettor-lab/v3-dnp-probe.py'
  'bettor-lab/v3-exposure-audit.mjs'
  'bettor-lab/v3-exposure.mjs'
  'bettor-lab/v3-exposure.test.mjs'
  'bettor-lab/v3-injury-audit.mjs'
  'bettor-lab/v3-injury-context.mjs'
  'bettor-lab/v3-injury-context.test.mjs'
  'bettor-lab/v3-injury-impact.py'
  'bettor-lab/v3-injury-impact.test.py'
  'bettor-lab/v3-injury-refresh.mjs'
  'bettor-lab/v3-lineup-workload.py'
  'bettor-lab/v3-lineup-workload.test.py'
  'bettor-lab/v3-participation-audit.py'
  'bettor-lab/v3-participation-audit.test.py'
  'bettor-lab/v3-shadow-cli.mjs'
  'bettor-lab/v3-shadow-publish.mjs'
  'bettor-lab/v3-shadow-scheduler.mjs'
  'bettor-lab/v3-shadow-scheduler.test.mjs'
  'bettor-lab/v3-shadow-settlement-cli.mjs'
  'bettor-lab/v3-shadow-settlement.mjs'
  'bettor-lab/v3-shadow-settlement.test.mjs'
  'bettor-lab/v3-shadow-tick.mjs'
  'bettor-lab/v3-shadow-tick.service'
  'bettor-lab/v3-shadow-tick.timer'
  'bettor-lab/v3-shadow.mjs'
  'bettor-lab/v3-shadow.test.mjs'
  'bettor-lab/v3-status-dataset.py'
  'bettor-lab/v3-status-dataset.test.py'
  'bettor-lab/v3-status-fetch.py'
  'bettor-lab/v3-status-inspect.py'
  'bettor-lab/v3-status-join.py'
  'bettor-lab/v3-status-join.test.py'
  'bettor-lab/v3-teammate-history.py'
  'bettor-lab/v3-teammate-history.test.py'
  'release/research-only/stage.py'
  'src/app/research-preview/bettor-lab/page.tsx'
  'src/app/research-preview/bettor-lab/shadow/page.tsx'
)
expected=$(printf '%s\n' "${paths[@]}" | LC_ALL=C sort)
actual=$(git status --porcelain=v1 --untracked-files=all | cut -c4- | LC_ALL=C sort)
[[ "$actual" == "$expected" ]] || { echo 'Unexpected or missing paths; review before staging'; diff -u <(printf '%s\n' "$expected") <(printf '%s\n' "$actual") || true; exit 1; }
for file in "${paths[@]}"; do [[ -f "$file" && ! -L "$file" ]]; done
for item in bettor-lab/local-shadow/ bettor-lab/local-morning-runs/ bettor-lab/local-workflow/ bettor-lab/local-retrospective/ .venv-v3/; do
 git check-ignore -q "$item" || { echo "Not ignored: $item"; exit 1; }
 [[ -z "$(git ls-files -- "$item")" ]] || { echo "Private runtime paths already tracked: $item"; exit 1; }
done
git diff --check
node --test bettor-lab/*.test.mjs
# These are local unit tests, not the historical data collectors or network probes.
for test in bettor-lab/v3-*.test.py; do
 PYTHONDONTWRITEBYTECODE=1 PYTHONPATH=data-foundation python3 "$test"
done
[[ "$(git status --porcelain=v1 --untracked-files=all | cut -c4- | LC_ALL=C sort)" == "$expected" ]] || { echo 'Working tree changed during checks'; exit 1; }
echo "Verified ${#paths[@]} explicit V3 paths."
if [[ "$mode" == --check ]]; then
 echo 'Check only; nothing staged or committed.'
 exit 0
fi
git add -- "${paths[@]}"
[[ "$(git diff --cached --name-only | LC_ALL=C sort)" == "$expected" ]] || { echo 'Unexpected staged paths; inspect index before commit'; exit 1; }
git diff --cached --check
git commit -m 'Checkpoint V3 private shadow research and prospective evaluation'
git status --short
git log -1 --oneline
echo 'Local checkpoint only; no push, merge or deployment.'
