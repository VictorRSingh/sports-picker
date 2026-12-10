#!/usr/bin/env bash
# Owner-run private preview only. Default is isolated verification, no cutover.
set -Eeuo pipefail
umask 077
mode="${1:---check}"
[[ $# -le 1 && ( "$mode" == --check || "$mode" == --deploy ) ]] || { echo 'Usage: bash bettor-lab/deploy-shadow-preview.sh [--check|--deploy]'; exit 2; }
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[[ $(id -u) != 0 ]] || { echo 'Run as the project owner, not root'; exit 1; }
name=sports-picker-bettor-lab-private
root="$PWD/bettor-lab"
day=2026-12-10
backup="$name-pre-v3-$(date -u +%Y%m%dT%H%M%SZ)-$$"
probe="$name-v3-smoke-$$"
gate="$name-v3-gate-$$"
candidate="$name-v3-candidate-$$"
for d in local-morning-runs local-workflow local-retrospective local-shadow; do
 [[ -d "$root/$d" && ! -L "$root/$d" ]]
done
[[ -f "$root/local-shadow/$day/shadow.json" ]]
exec 9>"$root/local-shadow/.deploy.lock"
flock -n 9 || { echo 'Another private deployment is active'; exit 1; }
scratch=$(mktemp -d)
old=""
probe_id=""
gate_id=""
candidate_id=""
cutover=0
success=0
live_url=http://127.0.0.1:3013
old_check(){ curl --noproxy '*' -fsS --max-time 5 "$live_url/research-preview/bettor-lab?cohort=recovery&day=$day" -o "$scratch/old-check.html" && grep -q 'Late paper recovery' "$scratch/old-check.html" && ! grep -q 'Local archive unavailable' "$scratch/old-check.html"; }
cleanup(){
 local rc=$?
 trap - EXIT INT TERM
 set +e
 [[ -z "$probe_id" ]] || docker rm -f "$probe_id" >/dev/null
 [[ -z "$gate_id" ]] || docker rm -f "$gate_id" >/dev/null
 if [[ $success != 1 && -n "$candidate_id" ]]; then
  docker rm -f "$candidate_id" >/dev/null || echo "Candidate cleanup failed: $candidate_id"
 fi
 if [[ $success != 1 && $cutover == 1 ]]; then
  echo 'Cutover failed; restoring exact previous private container.'
  local current
  current=$(docker inspect "$old" --format '{{.Name}}') || current=""
  if [[ "$current" == "/$backup" ]]; then
   docker rename "$old" "$name" || { echo "Rollback rename failed; previous container retained as $backup ($old)"; rc=1; }
  elif [[ "$current" != "/$name" ]]; then
   echo "Unexpected previous container name: $current ($old)"; rc=1
  fi
  if [[ "$(docker inspect "$old" --format '{{.Name}}')" == "/$name" ]]; then
   docker start "$old" >/dev/null || rc=1
   local restored=0
   for i in {1..30}; do if old_check; then restored=1; break; fi; sleep 1; done
   if [[ $restored == 1 ]]; then echo 'Previous private preview restored and HTTP verified.'; else echo 'Rollback HTTP verification failed; operator review required.'; rc=1; fi
  fi
 fi
 rm -rf -- "$scratch"
 exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# Confirm the exact target is a running private preview with the expected loopback port.
old=$(docker inspect --type container "$name" --format '{{.Id}}')
docker inspect "$old" | python3 -c '
import json,sys
c=json.load(sys.stdin)[0]
assert c["Name"]=="/sports-picker-bettor-lab-private" and c["State"]["Running"]
assert c["HostConfig"]["PortBindings"]=={"3003/tcp":[{"HostIp":"127.0.0.1","HostPort":"3013"}]}
assert c["Config"]["Labels"].get("sports-picker.release.mode")=="private"
assert {"SPORTS_RESEARCH_PRIVATE_PREVIEW=1","SPORTS_DESKTOP_RESEARCH=1"}<=set(c["Config"]["Env"])
'
old_check
for n in "$backup" "$probe" "$gate" "$candidate"; do
 if docker container inspect "$n" >/dev/null 2>&1; then echo "Reserved container name occupied: $n"; exit 1; fi
done
node --test bettor-lab/*.test.mjs
mkdir "$scratch/private" "$scratch/public"
manifest=$(python3 release/research-only/stage.py "$scratch/private" --mode private)
python3 release/research-only/stage.py "$scratch/public" --mode public
[[ -f "$scratch/private/src/app/research-preview/bettor-lab/shadow/page.tsx" ]]
[[ ! -e "$scratch/public/src/app/research-preview/bettor-lab/shadow" ]]
digest=$(python3 -c 'import json,sys; print(json.load(sys.stdin)["sha256"])' <<< "$manifest")
tag="sports-picker-research:shadow-private-${digest:0:16}"
docker build --label sports-picker.release.mode=private --label "sports-picker.release.source-sha256=$digest" -t "$tag" "$scratch/private"
image=$(docker image inspect "$tag" --format '{{.Id}}')
[[ "$(docker image inspect "$image" --format '{{index .Config.Labels "sports-picker.release.mode"}}')" == private ]]
base=(--user "$(id -u):$(id -g)" --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,noexec,nosuid,size=32m)
args=("${base[@]}" -e SPORTS_RESEARCH_PRIVATE_PREVIEW=1 -e SPORTS_DESKTOP_RESEARCH=1)
for d in local-morning-runs local-workflow local-retrospective local-shadow; do
 args+=(--mount "type=bind,src=$root/$d,dst=/app/bettor-lab/$d,readonly")
done
check='const paths=[["/research-preview/bettor-lab?cohort=recovery&day=2026-12-10",["Recovery tickets","Late paper recovery","Conservative","Random Control"]],["/research-preview/bettor-lab?cohort=morning&day=2026-12-09",["Morning experiment","2026-12-09"]],["/research-preview/bettor-lab/shadow?day=2026-12-10",["V3 Shadow evaluation","Frozen estimates","490","Settlement progress","Baseline comparison","Frozen observations","older-status-provisional"]],["/research-preview/bettor-lab/shadow?day=2026-12-10&metric=points",["Frozen observations","points"]]];for(const [path,markers] of paths){const r=await fetch("http://127.0.0.1:3003"+path,{signal:AbortSignal.timeout(5000)});const b=await r.text();if(!r.ok||/Local archive unavailable|Private shadow archive unavailable or invalid|No published shadow archive/.test(b)||!markers.every(m=>b.includes(m)))throw Error("Archive render failed: "+path+" "+r.status);}console.log("V2 morning/recovery and V3 rendered");'
gate_check='const r=await fetch("http://127.0.0.1:3003/research-preview/bettor-lab/shadow",{signal:AbortSignal.timeout(5000)});if(r.status!==404)throw Error("Private flag gate returned "+r.status);console.log("Private flag gate verified");'
wait_check(){
 local id="$1" code="$2"
 for i in {1..30}; do
  if docker exec "$id" node --input-type=module -e "$code"; then return 0; fi
  sleep 1
 done
 return 1
}
# No published ports and no external network during candidate smoke.
probe_id=$(docker create --name "$probe" --network none "${args[@]}" "$image")
docker start "$probe_id" >/dev/null
wait_check "$probe_id" "$check"
docker inspect "$probe_id" | python3 -c 'import json,sys; c=json.load(sys.stdin)[0]; assert c["HostConfig"]["NetworkMode"]=="none" and c["HostConfig"]["ReadonlyRootfs"]; m=[m for m in c["Mounts"] if m["Destination"]=="/app/bettor-lab/local-shadow"]; assert len(m)==1 and not m[0]["RW"]'
docker rm -f "$probe_id" >/dev/null
probe_id=""
# Leave the parent preview flag enabled but omit the desktop flag, checking the route itself.
gate_id=$(docker create --name "$gate" --network none "${base[@]}" -e SPORTS_RESEARCH_PRIVATE_PREVIEW=1 -e SPORTS_DESKTOP_RESEARCH=0 "$image")
docker start "$gate_id" >/dev/null
wait_check "$gate_id" "$gate_check"
docker rm -f "$gate_id" >/dev/null
gate_id=""
if [[ "$mode" == --check ]]; then
 success=1
 echo "Isolated private build and smoke verified: $image. Existing preview unchanged."
 exit 0
fi
# Create first, without starting or binding the port. Use exact IDs for all mutations.
candidate_id=$(docker create --name "$candidate" --restart unless-stopped -p 127.0.0.1:3013:3003 "${args[@]}" "$image")
[[ "$(docker inspect --type container "$name" --format '{{.Id}}')" == "$old" ]]
old_check
cutover=1
docker stop "$old" >/dev/null
docker rename "$old" "$backup"
docker rename "$candidate_id" "$name"
docker start "$candidate_id" >/dev/null
wait_check "$candidate_id" "$check"
docker inspect "$candidate_id" | python3 -c 'import json,sys; c=json.load(sys.stdin)[0]; assert c["HostConfig"]["PortBindings"]=={"3003/tcp":[{"HostIp":"127.0.0.1","HostPort":"3013"}]}; assert c["HostConfig"]["ReadonlyRootfs"]; m=[m for m in c["Mounts"] if m["Destination"]=="/app/bettor-lab/local-shadow"]; assert len(m)==1 and not m[0]["RW"]'
curl --noproxy '*' -fsS --max-time 10 "$live_url/research-preview/bettor-lab/shadow?day=$day" -o "$scratch/live.html"
grep -q 'V3 Shadow evaluation' "$scratch/live.html"
grep -q 'Frozen estimates' "$scratch/live.html"
grep -q '490' "$scratch/live.html"
! grep -q 'Private shadow archive unavailable or invalid' "$scratch/live.html"
old_check
success=1
echo "Private V3 preview deployed: $image"
echo "Previous private container retained: $backup ($old)"
echo "$live_url/research-preview/bettor-lab/shadow?day=$day"
echo 'Public CP14 and Nginx unchanged.'
