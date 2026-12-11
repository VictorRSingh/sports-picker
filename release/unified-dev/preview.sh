#!/usr/bin/env bash
# Owner-run development only; never touches existing services, proxy or public deployment.
set -Eeuo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
mode="${1:---check}"
[[ $# -le 1 && ( "$mode" == --check || "$mode" == --start || "$mode" == --refresh || "$mode" == --reset ) ]] || exit 2
[[ $(id -u) != 0 ]]
name=sports-picker-unified-dev
probe="$name-smoke-$$"
root="$PWD/bettor-lab"
projection="$HOME/.local/share/sports-picker-data/public-projection"
config="$HOME/.config/sports-picker-unified-dev"
scratch=$(mktemp -d)
probe_id=""
old_id=""
new_id=""
cutover=0
success=0
credential_change=0
backup="${name}-before-ui-$(date -u +%Y%m%dT%H%M%SZ)-$$"
cleanup(){
 local rc=$?
 trap - EXIT INT TERM
 set +e
 [[ -z "$probe_id" ]] || docker rm -f "$probe_id" >/dev/null
 if [[ "$success" == 0 && -n "$new_id" ]];then docker rm -f "$new_id" >/dev/null || rc=1;fi
 if [[ "$success" == 0 && "$credential_change" == 1 ]];then
  mv -T -- "$scratch/previous-owner.env" "$config/owner.env" || { echo "Credential rollback failed; owner review required.";rc=1; }
 fi
 if [[ "$success" == 0 && "$cutover" == 1 ]];then
  if [[ "$(docker inspect "$old_id" --format '{{.Name}}')" == "/$backup" ]];then docker rename "$old_id" "$name" || rc=1;fi
  if [[ "$(docker inspect "$old_id" --format '{{.Name}}')" == "/$name" ]];then docker start "$old_id" >/dev/null || rc=1;else rc=1;fi
  if [[ $rc != 0 ]];then echo "Refresh failed; inspect retained previous preview $old_id and its status.";fi
 fi
 rm -rf -- "$scratch";exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
if [[ "$mode" != --check ]];then
 python3 - "$config" <<'PY'
import os,pathlib,stat,sys
p=pathlib.Path(sys.argv[1]);p.mkdir(parents=True,exist_ok=True,mode=0o700)
s=p.lstat()
if not stat.S_ISDIR(s.st_mode) or s.st_uid!=os.getuid() or s.st_mode&0o077:raise SystemExit('Unsafe credential directory')
PY
 exec 9<"$config"
 flock -n 9 || { echo 'Another preview operation is active.';exit 1; }
fi
[[ -f "$projection/research.json" && ! -L "$projection" ]]
for d in local-morning-runs local-workflow local-retrospective local-shadow;do [[ -d "$root/$d" && ! -L "$root/$d" ]];done
[[ -f "$root/local-shadow/2026-12-10/shadow.json" ]]
if [[ "$mode" == --start ]] && docker container inspect "$name" >/dev/null 2>&1;then echo 'Development preview already exists; no replacement performed.';exit 1;fi
if [[ "$mode" == --refresh || "$mode" == --reset ]];then
 old_id=$(docker inspect --type container "$name" --format '{{.Id}}')
 docker inspect "$old_id" | python3 -c 'import sys,json;c=json.load(sys.stdin)[0];assert c["State"]["Running"] and c["Config"]["Labels"].get("sports-picker.release.mode")=="unified-dev" and c["HostConfig"]["PortBindings"]=={"3003/tcp":[{"HostIp":"127.0.0.1","HostPort":"3014"}]}'
 [[ -f "$config/owner.env" && ! -L "$config/owner.env" ]]
fi
if [[ "$mode" == --reset ]];then
 python3 - "$config" <<'PY'
import pathlib,sys,os,stat,re
p=pathlib.Path(sys.argv[1])
for name in ('owner.env','owner-reset.env'):
    f=p/name;s=f.lstat()
    if not stat.S_ISREG(s.st_mode) or s.st_uid!=os.getuid() or s.st_mode&0o077 or s.st_size>1024:raise SystemExit("Unsafe credential file")
pending=(p/'owner-reset.env').read_text()
if not re.fullmatch(r"SPORTS_UNIFIED_PASSWORD_SCRYPT=[a-f0-9]{32}:[a-f0-9]{64}\nSPORTS_UNIFIED_SESSION_KEY=[a-f0-9]{64}\n",pending):raise SystemExit("Invalid staged credential")
PY
fi
node --experimental-strip-types --test release/unified-dev/auth.test.mjs release/unified-dev/shadow-view.test.mjs release/unified-dev/player-image.test.mjs release/unified-dev/performance-view.test.mjs
mkdir "$scratch/stage"
manifest=$(python3 release/unified-dev/stage.py "$scratch/stage")
digest=$(python3 -c 'import json,sys;print(json.load(sys.stdin)["sha256"])' <<< "$manifest")
tag="sports-picker-research:unified-dev-${digest:0:16}"
docker build --label sports-picker.release.mode=unified-dev --label "sports-picker.release.source-sha256=$digest" -t "$tag" "$scratch/stage"
image=$(docker image inspect "$tag" --format '{{.Id}}')
[[ "$(docker image inspect "$image" --format '{{index .Config.Labels "sports-picker.release.mode"}}')" == unified-dev ]]
args=(--user "$(id -u):$(id -g)" --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,noexec,nosuid,size=32m -e SPORTS_UNIFIED_DEV=1 -e SPORTS_RESEARCH_PRIVATE_PREVIEW=1 -e SPORTS_DESKTOP_RESEARCH=0 -e SPORTS_RESEARCH_PROJECTION=/projection/research.json --mount "type=bind,src=$projection,dst=/projection,readonly")
for d in local-morning-runs local-workflow local-retrospective local-shadow; do args+=(--mount "type=bind,src=$root/$d,dst=/app/bettor-lab/$d,readonly");done
# Test with a throwaway credential, never the actual owner password.
python3 - "$scratch" <<'PY'
import pathlib,secrets,hashlib,sys
p=pathlib.Path(sys.argv[1]);password=secrets.token_urlsafe(32)
(p/"password").write_text(password)
salt=secrets.token_bytes(16);digest=hashlib.scrypt(password.encode(),salt=salt,n=32768,r=8,p=1,dklen=32,maxmem=64*1024*1024)
(p/"smoke.env").write_text("SPORTS_UNIFIED_PASSWORD_SCRYPT="+salt.hex()+":"+digest.hex()+"\nSPORTS_UNIFIED_SESSION_KEY="+secrets.token_hex(32)+"\n")
PY
probe_id=$(docker create --name "$probe" --network none "${args[@]}" --env-file "$scratch/smoke.env" --mount "type=bind,src=$PWD/release/unified-dev/smoke.mjs,dst=/smoke.mjs,readonly" "$image")
docker start "$probe_id" >/dev/null
ready=0
for i in {1..30};do
 if docker exec "$probe_id" node -e 'fetch("http://127.0.0.1:3003/owner-login").then(r=>{if(r.status!==200)process.exit(1)}).catch(()=>process.exit(1))';then ready=1;break;fi
 sleep 1
done
[[ $ready == 1 ]]
docker exec -i "$probe_id" node /smoke.mjs < "$scratch/password"
docker rm -f "$probe_id" >/dev/null;probe_id=""
if [[ "$mode" == --check ]];then echo "Isolated unified build and authentication smoke passed: $image";exit 0;fi
# Real preview credential is created once, outside repository and image.
python3 - "$config" <<'PY'
import pathlib,secrets,hashlib,sys,os,stat
p=pathlib.Path(sys.argv[1]);p.mkdir(parents=True,exist_ok=True,mode=0o700)
s=p.lstat()
if not stat.S_ISDIR(s.st_mode) or s.st_uid!=os.getuid() or s.st_mode&0o077:raise SystemExit("Unsafe credential directory")
f=p/"owner.env"
if not f.exists():
    password=secrets.token_urlsafe(32)
    with f.open("x") as stream:stream.write("SPORTS_UNIFIED_PASSWORD_SHA256="+hashlib.sha256(password.encode()).hexdigest()+"\nSPORTS_UNIFIED_SESSION_KEY="+secrets.token_hex(32)+"\n")
    print("Save this generated preview password securely (shown once): "+password)
else:
    s=f.lstat()
    if not stat.S_ISREG(s.st_mode) or s.st_uid!=os.getuid() or s.st_mode&0o077:raise SystemExit("Unsafe credential file")
    print("Using existing owner credentials.")
PY
env_file="$config/owner.env"
if [[ "$mode" == --reset ]];then
 cp -p -- "$env_file" "$scratch/previous-owner.env"
 env_file="$config/owner-reset.env"
fi
new_id=$(docker create --name "${name}-candidate-$$" --network bridge -p 127.0.0.1:3014:3003 "${args[@]}" --env-file "$env_file" "$image")
if [[ "$mode" == --refresh || "$mode" == --reset ]];then
 [[ "$(docker inspect --type container "$name" --format '{{.Id}}')" == "$old_id" ]]
 cutover=1
 docker stop "$old_id" >/dev/null
 docker rename "$old_id" "$backup"
fi
docker rename "$new_id" "$name"
docker start "$new_id" >/dev/null
ready=0
for i in {1..30};do
 if curl --noproxy '*' -fsS --max-time 5 http://127.0.0.1:3014/owner-login -o "$scratch/login.html" && grep -q 'Sign in to Bettor Lab' "$scratch/login.html" && [[ "$(curl --noproxy '*' -sS --max-time 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:3014/research-preview/bettor-lab/shadow)" == 307 ]];then ready=1;break;fi
 sleep 1
done
[[ $ready == 1 ]]
if [[ "$mode" == --reset ]];then
 credential_change=1
 mv -T -- "$config/owner-reset.env" "$config/owner.env"
fi
success=1
if [[ "$mode" == --refresh || "$mode" == --reset ]];then echo "Previous unified preview retained: $backup";fi
if [[ "$mode" == --reset ]];then echo "Owner password changed; previous sessions invalid on active preview.";fi
echo 'Development preview only: http://127.0.0.1:3014/research-preview/today'
echo 'Access through SSH tunnel; public and existing private services untouched.'
