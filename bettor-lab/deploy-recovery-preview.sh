#!/usr/bin/env bash
# Owner-run private-only release. Never modify Nginx or the public CP14 service.
set -Eeuo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/.."
name=sports-picker-bettor-lab-private
root="$PWD/bettor-lab"
day=2026-12-10
backup="$name-pre-recovery-$(date -u +%Y%m%dT%H%M%SZ)"
probe="$name-smoke-$$"
scratch=$(mktemp -d)
old_stopped=0
old_renamed=0
new_started=0
success=0
cleanup(){
 local rc=$?
 trap - EXIT
 set +e
 docker rm -f "$probe" >/dev/null 2>&1 || true
 if [[ $success != 1 ]]; then
  if [[ $new_started == 1 ]]; then docker rm -f "$name" >/dev/null || echo 'Candidate cleanup needs operator review'; fi
  if [[ $old_renamed == 1 ]]; then
   if docker rename "$backup" "$name"; then docker start "$name" >/dev/null || echo 'Rollback start failed; operator review required'; else echo "Rollback rename failed; retained $backup"; fi
  elif [[ $old_stopped == 1 ]]; then docker start "$name" >/dev/null || echo 'Rollback start failed'; fi
 fi
 rm -rf -- "$scratch"
 exit "$rc"
}
trap cleanup EXIT
[[ $(id -u) != 0 ]]
[[ -f "$root/local-morning-runs/recovery/$day/capture.json" ]]
[[ "$(docker inspect "$name" --format '{{.State.Running}}')" == true ]]
# Confirm the existing service has only the expected loopback binding.
docker inspect "$name" --format '{{json .HostConfig.PortBindings}}' | python3 -c 'import sys,json; assert json.load(sys.stdin)=={"3003/tcp":[{"HostIp":"127.0.0.1","HostPort":"3013"}]}'
if docker container inspect "$backup" >/dev/null 2>&1;then echo 'Backup name occupied';exit 1;fi
node --test bettor-lab/*.test.mjs
mkdir "$scratch/stage"
manifest=$(python3 release/research-only/stage.py "$scratch/stage" --mode private)
digest=$(python3 -c 'import json,sys;print(json.load(sys.stdin)["sha256"])' <<< "$manifest")
tag="sports-picker-research:recovery-private-${digest:0:16}"
docker build --label sports-picker.release.mode=private --label "sports-picker.release.source-sha256=$digest" -t "$tag" "$scratch/stage"
image=$(docker image inspect "$tag" --format '{{.Id}}')
[[ "$(docker image inspect "$image" --format '{{index .Config.Labels "sports-picker.release.mode"}}')" == private ]]
args=(--user "$(id -u):$(id -g)" --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,noexec,nosuid,size=32m -e SPORTS_RESEARCH_PRIVATE_PREVIEW=1 -e SPORTS_DESKTOP_RESEARCH=1 --mount "type=bind,src=$root/local-morning-runs,dst=/app/bettor-lab/local-morning-runs,readonly" --mount "type=bind,src=$root/local-workflow,dst=/app/bettor-lab/local-workflow,readonly" --mount "type=bind,src=$root/local-retrospective,dst=/app/bettor-lab/local-retrospective,readonly")
# Isolated candidate verification before touching the existing service.
docker run -d --name "$probe" --network none "${args[@]}" "$image" >/dev/null
check='const paths=[["/research-preview/bettor-lab?cohort=recovery&day=2026-12-10",["Recovery tickets","Late paper recovery","2026-12-10","Awaiting","Conservative","Random Control"]],["/research-preview/bettor-lab?cohort=morning&day=2026-12-09",["Morning experiment","2026-12-09"]]];for(const [path,markers] of paths){const r=await fetch("http://127.0.0.1:3003"+path);const b=await r.text();if(!r.ok||b.includes("Local archive unavailable")||!markers.every(m=>m==="Awaiting"?b.includes("Unresolved"):b.includes(m)))throw Error("Archive render failed: "+path+" "+r.status);};console.log("Recovery and morning archive rendered");'
ready=0
for i in {1..30};do
 if docker exec "$probe" node --input-type=module -e "$check" 2>/dev/null;then ready=1;break;fi
 sleep 1
done
[[ $ready == 1 ]] || { echo 'Private candidate failed archive smoke; original unchanged';exit 1; }
docker rm -f "$probe" >/dev/null
docker stop "$name" >/dev/null
old_stopped=1
docker rename "$name" "$backup"
old_renamed=1
docker run -d --name "$name" --restart unless-stopped -p 127.0.0.1:3013:3003 "${args[@]}" "$image" >/dev/null
new_started=1
ready=0
for i in {1..30};do
 if docker exec "$name" node --input-type=module -e "$check" 2>/dev/null && curl --noproxy '*' -fsS --max-time 5 'http://127.0.0.1:3013/research-preview/bettor-lab?cohort=recovery&day=2026-12-10' -o "$scratch/page.html" && grep -q 'Late paper recovery' "$scratch/page.html" && ! grep -q 'Local archive unavailable' "$scratch/page.html";then ready=1;break;fi
 sleep 1
done
[[ $ready == 1 ]] || { echo 'Live private smoke failed; restoring previous container';exit 1; }
success=1
echo "Private recovery dashboard deployed: $image"
echo "Previous container retained: $backup"
echo 'URL: http://127.0.0.1:3013/research-preview/bettor-lab?cohort=recovery&day=2026-12-10'
echo 'Public CP14 proxy and containers not modified.'
