#!/usr/bin/env bash
set -euo pipefail
name=sports-picker-bettor-lab-private
backup=$name-pre-revised
image=sports-picker-research:cp8-private-83cfbe578a2d2331
root="$HOME/Apps/sports-picker/bettor-lab"
docker image inspect "$image" >/dev/null
if docker container inspect "$backup" >/dev/null 2>&1; then echo 'backup name occupied';exit 1;fi
docker stop "$name" >/dev/null
docker rename "$name" "$backup"
rollback(){ docker rm -f "$name" >/dev/null 2>&1 || true; docker rename "$backup" "$name";docker start "$name" >/dev/null; }
trap rollback ERR
docker run -d --name "$name" --restart unless-stopped --user "$(id -u):$(id -g)" --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,noexec,nosuid,size=32m -p 127.0.0.1:3013:3003 -e SPORTS_RESEARCH_PRIVATE_PREVIEW=1 -e SPORTS_DESKTOP_RESEARCH=1 --mount "type=bind,src=$root/local-morning-runs,dst=/app/bettor-lab/local-morning-runs,readonly" --mount "type=bind,src=$root/local-workflow,dst=/app/bettor-lab/local-workflow,readonly" --mount "type=bind,src=$root/local-retrospective,dst=/app/bettor-lab/local-retrospective,readonly" "$image" >/dev/null
for i in {1..12};do
 if curl -fsS 'http://127.0.0.1:3013/research-preview/bettor-lab?cohort=revised&day=2026-12-08' -o /tmp/sports-revised-check.html 2>/dev/null && grep -q 'Derrick White' /tmp/sports-revised-check.html && grep -q 'Revised tickets' /tmp/sports-revised-check.html && ! grep -q 'Local archive unavailable' /tmp/sports-revised-check.html;then
  curl -fsS 'http://127.0.0.1:3013/research-preview/bettor-lab?cohort=morning&day=2026-12-08' -o /tmp/sports-morning-check.html
  grep -q 'Stephon Castle' /tmp/sports-morning-check.html
  echo 'Revised and original dashboard rendered successfully';trap - ERR;exit 0
 fi
 sleep 1
done
false
