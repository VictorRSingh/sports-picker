#!/usr/bin/env bash
# Explicit owner-run public cutover, pinned to the CP8 rehearsal image.
# Retains the verified running public-picks-preview container and rolls back the domain on failure.
set -Eeuo pipefail
umask 077
[[ $EUID == 0 ]] || { echo "Run with sudo bash release/research-only/cp8-cutover.sh"; exit 1; }
[[ $# == 0 ]]
host=sports.victorsingh.ca
site=/etc/nginx/sites-available/$host
enabled=/etc/nginx/sites-enabled/$host
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
projection=/home/victor/.local/share/sports-picker-data/public-projection
candidate=sports-picker-public-cp8
image=sha256:ab9d03e7b137269125de878d022aef22fc175136f9a746d9988977414b7ca0e7
digest=b15c81d7357c1939ea89e3cead62d5294ad3d69f16ea90cac3f9239dec95a0c4
previous=sports-picker-public
receipt="$repo/data-foundation/cache/cp8-cutover-status.json"
exec 9>/run/lock/sports-picker-cp8-cutover.lock
flock -n 9
backup="/root/sports-research-backups/$(date -u +%Y%m%dT%H%M%SZ)-cp8"
install -d -m 0700 "$backup"
created=0
switched=0
success=0
rolled_back=0
safe_cleanup=1
oldimage=""
candidate_ip=""
phase=initial_checks
probe_path=""
probe_code=""
probe_release=""
record(){
    python3 - "$receipt" "$1" "$image" "$oldimage" "$candidate" "$backup" "$rolled_back" "$phase" "$probe_path" "$probe_code" "$probe_release" <<'PY'
import datetime,json,os,sys,tempfile
from pathlib import Path
p,status,image,old,container,backup,rollback,phase,probe_path,probe_code,probe_release=sys.argv[1:]
p=Path(p)
data={"status":status,"phase":phase,"last_probe":{"path":probe_path,"http":probe_code,"release":probe_release},"checked_at":datetime.datetime.now(datetime.timezone.utc).isoformat(),"image_id":image,"previous_image_id":old,"container":container,"backup":backup,"rollback_verified":rollback=="1","scope":"public descriptive research; no private diagnostics, no new odds capture"}
# Keep receipt writable by the owner, not root-owned.
fd,tmp=tempfile.mkstemp(prefix=".cp8-cutover-",dir=p.parent)
with os.fdopen(fd,"w") as f:json.dump(data,f,indent=2)
owner=p.parent.stat();os.chown(tmp,owner.st_uid,owner.st_gid);os.chmod(tmp,0o600);os.replace(tmp,p)
PY
}
request(){ curl --noproxy '*' --resolve "$host:443:127.0.0.1" --silent --show-error --max-time 15 "$@"; }
old_healthy(){
    local code
    code="$(request -D "$backup/old-check.headers" -o "$backup/old-check.html" -w '%{http_code}' "https://$host/research-preview")"
    [[ "$code" == 200 ]] && grep -qi '^X-Sports-Release: public-1' "$backup/old-check.headers" && grep -q 'Matchup research' "$backup/old-check.html"
}
wait_old(){
    for i in $(seq 1 20); do
        if old_healthy; then return 0; fi
        sleep 1
    done
    return 1
}
cleanup(){
    local rc=$?
    trap - EXIT
    set +e
    if [[ $success == 1 ]]; then exit 0; fi
    if [[ $switched == 1 ]]; then
        echo "Cutover verification failed; restoring previously verified public configuration."
        install -m 0644 "$backup/nginx-original.conf" "$site"
        if nginx -t && systemctl reload nginx && wait_old; then rolled_back=1
        else
            echo "Previous public service did not verify; switching only Sports Picker to maintenance."
            install -m 0644 "$here/nginx-maintenance.conf" "$site"
            if ! (nginx -t && systemctl reload nginx); then safe_cleanup=0; echo "URGENT: Nginx rollback failed; candidate retained for recovery."; fi
        fi
    fi
    if [[ $created == 1 && $safe_cleanup == 1 ]]; then docker rm -f "$candidate" >/dev/null || echo "Candidate cleanup failed; inspect $candidate"; fi
    record failed_or_blocked || true
    echo "CP8 not deployed. Failed phase: $phase. Backup/diagnostics: $backup"
    exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# Refuse unknown proxy configuration, unknown current deployment, or tag mismatch.
[[ "$(readlink -f "$enabled")" == "$site" && -f "$site" && ! -L "$site" ]]
phase=proxy_config
recover_maintenance=0
if cmp -s "$site" "$here/nginx-public.conf"; then :
elif cmp -s "$site" "$here/nginx-maintenance.conf"; then recover_maintenance=1
else echo "Current Nginx config is not a recognized public or maintenance configuration; no changes made."; exit 1
fi
phase=candidate_image
[[ "$(docker image inspect "$image" --format '{{.Id}}')" == "$image" ]]
[[ "$(docker image inspect "$image" --format '{{index .Config.Labels "sports-picker.release.source-sha256"}}')" == "$digest" ]]
[[ "$(docker image inspect "$image" --format '{{index .Config.Labels "sports-picker.release.mode"}}')" == public ]]
phase=previous_container
[[ "$(docker inspect "$previous" --format '{{.State.Running}}')" == true ]]
[[ "$(docker inspect "$previous" --format '{{.Config.Image}}')" == sports-picker-research:public-picks-preview ]]
oldimage="$(docker inspect "$previous" --format '{{.Image}}')"
[[ "$oldimage" == sha256:fe3445452c34c628dfe269db8708989a695a208172810b7f1cfd45bce51e2c78 ]]
[[ "$(docker inspect "$previous" --format '{{json .NetworkSettings.Ports}}')" == '{"3003/tcp":null}' ]]
if docker container inspect "$candidate" >/dev/null 2>&1; then echo "Candidate name already exists; inspect it before retrying."; exit 1; fi
phase=previous_https
nginx -t
if [[ "$recover_maintenance" == 1 ]]; then
    phase=recover_previous_public
    # Only restore the exact previously verified public configuration, never legacy.
    prior=/root/sports-research-backups/20261207T014846Z-cp8/nginx-original.conf
    cmp -s "$prior" "$here/nginx-public.conf"
    curl --noproxy '*' -fsS --max-time 10 http://192.168.48.3:3003/research-preview -o "$backup/restore-check.html"
    grep -q "Matchup research" "$backup/restore-check.html"
    install -m 0644 "$prior" "$site"
    if ! (nginx -t && systemctl reload nginx && wait_old); then
        install -m 0644 "$here/nginx-maintenance.conf" "$site"
        nginx -t && systemctl reload nginx || true
        echo "Previous public recovery did not verify."; exit 1
    fi
    echo "Previous public site recovered and verified."
fi
phase=previous_https
wait_old
for p in /api/research/v1 /api/ai/betting /src.zip; do
    [[ "$(request -o /dev/null -w '%{http_code}' "https://$host$p")" == 404 ]]
done
cp -a "$site" "$backup/nginx-original.conf"
# Check data and mount without printing any private records or container environment.
phase=projection_integrity
python3 - "$projection" "$repo/data-foundation/cache/public-projection-status.json" <<'PY'
import hashlib,json,sys
from pathlib import Path
p=Path(sys.argv[1]);receipt=json.loads(Path(sys.argv[2]).read_text())
names={"research.json","odds.json","price-context.json"}
assert p.is_dir() and not p.is_symlink() and p.stat().st_mode&0o077==0
assert {x.name for x in p.iterdir()}==names
assert receipt["status"]=="ok"
hashes={}
for n in names:
    f=p/n
    assert f.is_file() and not f.is_symlink() and f.stat().st_mode&0o077==0 and 0<f.stat().st_size<=32*1024*1024
    hashes[n]=hashlib.sha256(f.read_bytes()).hexdigest()
assert hashes==receipt["sha256"]
r=json.loads((p/"research.json").read_text())
c=json.loads((p/"price-context.json").read_text())
assert c["research_sha256"]==hashes["research.json"] and c["odds_sha256"]==hashes["odds.json"]
assert all(x["predictions_enabled"] is False and x["odds_enabled"] is False for x in r["leagues"].values())
print("Public-only projection and hashes verified.")
PY
phase=network
network="$(docker inspect "$previous" --format '{{range $k,$v := .NetworkSettings.Networks}}{{println $k}}{{end}}')"
[[ "$network" =~ ^[a-zA-Z0-9_.-]+$ && "$network" != bridge && "$network" != host && "$network" != none ]]
[[ "$(docker network inspect "$network" --format '{{.Driver}}')" == bridge ]]
[[ "$(docker inspect "$previous" --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}')" == 192.168.48.3 ]]
# Existing public data owner is the least-privileged reader; never run as root.
uid="$(stat -c %u "$projection")"
gid="$(stat -c %g "$projection")"
[[ "$uid" != 0 ]]
phase=candidate_start
docker run -d --name "$candidate" --network "$network" --ip 192.168.48.4 --restart unless-stopped \
    --user "$uid:$gid" --cap-drop ALL --security-opt no-new-privileges \
    --memory 1g --pids-limit 128 \
    --mount "type=bind,src=$projection,dst=/projection,readonly" \
    -e SPORTS_RESEARCH_PRIVATE_PREVIEW=1 -e SPORTS_RESEARCH_PROJECTION=/projection/research.json \
    "$image" >/dev/null
created=1
[[ "$(docker inspect "$candidate" --format '{{.Image}}')" == "$image" ]]
[[ "$(docker inspect "$candidate" --format '{{json .NetworkSettings.Ports}}')" == '{"3003/tcp":null}' ]]
[[ "$(docker inspect "$candidate" --format '{{len .Mounts}}')" == 1 ]]
[[ "$(docker inspect "$candidate" --format '{{range .Mounts}}{{.Source}}:{{.Destination}}:{{.RW}}{{end}}')" == "$projection:/projection:false" ]]
candidate_ip="$(docker inspect "$candidate" --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}')"
[[ "$candidate_ip" == 192.168.48.4 ]]
phase=candidate_readiness
ready=0
for i in $(seq 1 30); do
    if curl --noproxy '*' -fsS --max-time 3 "http://$candidate_ip:3003/research-preview" -o "$backup/candidate.html" && grep -q 'Matchup research' "$backup/candidate.html" && ! grep -q 'Research preview unavailable' "$backup/candidate.html"; then ready=1;break;fi
    sleep 1
done
[[ "$ready" == 1 ]]
smoke(){
    local base="$1" transport="$2" p expected code
    local -a args=()
    [[ "$transport" == proxy ]] && args=(--resolve "$host:443:127.0.0.1")
    for p in /research-preview /research-preview/prices /research-preview/saved; do
        code="$(curl --noproxy '*' "${args[@]}" -sS --max-time 15 -D "$backup/check.headers" -o "$backup/check.html" -w '%{http_code}' "$base$p")"
        probe_path="$p"; probe_code="$code"; probe_release="$(awk 'tolower($1)=="x-sports-release:" {gsub(/\r/,"",$2); print $2}' "$backup/check.headers")"
        echo "$transport $probe_path HTTP $probe_code release $probe_release"
        [[ "$code" == 200 ]]
        case "$p" in
            /research-preview) expected="Matchup research";;
            /research-preview/prices) expected="Captured sportsbook prices";;
            /research-preview/saved) expected="Research selection tracker";;
        esac
        grep -q "$expected" "$backup/check.html"
        if grep -q 'Persistent research records\|Price snapshot unavailable\|Research preview unavailable' "$backup/check.html"; then return 1; fi
        if [[ "$transport" == proxy ]]; then grep -qi '^X-Sports-Release: cp8-public' "$backup/check.headers"; fi
    done
    for p in /api/research/v1 /api/ai/betting /research-preview/models /src.zip /selection-review.json /cp6-model-diagnostics.json; do
        code="$(curl --noproxy '*' "${args[@]}" -sS --max-time 15 -D "$backup/check.headers" -o /dev/null -w '%{http_code}' "$base$p")"
        probe_path="$p"; probe_code="$code"; probe_release="$(awk 'tolower($1)=="x-sports-release:" {gsub(/\r/,"",$2); print $2}' "$backup/check.headers")"
        echo "$transport $probe_path HTTP $probe_code release $probe_release"
        [[ "$code" == 404 ]]
    done
}
phase=candidate_smoke
smoke "http://$candidate_ip:3003" direct
echo "Candidate passed actual-data route tests. Switching only the Sports Picker proxy."
# Change only the two known literals; leave TLS, API denial and request limits intact.
sed -e "s|proxy_pass http://192.168.48.3:3003;|proxy_pass http://$candidate_ip:3003;|" \
    -e 's|X-Sports-Release "public-1"|X-Sports-Release "cp8-public"|' \
    "$backup/nginx-original.conf" > "$backup/nginx-candidate.conf"
phase=proxy_switch
switched=1
install -m 0644 "$backup/nginx-candidate.conf" "$site"
nginx -t
systemctl reload nginx
phase=https_readiness
ready=0
for i in $(seq 1 25); do
    probe_path=/research-preview
    probe_code="$(request -D "$backup/check.headers" -o "$backup/check.html" -w '%{http_code}' "https://$host$probe_path" || true)"
    probe_release="$(awk 'tolower($1)=="x-sports-release:" {gsub(/\r/,"",$2); print $2}' "$backup/check.headers" 2>/dev/null || true)"
    if [[ "$probe_code" == 200 && "$probe_release" == cp8-public ]] && grep -q "Matchup research" "$backup/check.html"; then ready=1; break; fi
    sleep 1
done
[[ "$ready" == 1 ]]
phase=https_smoke
smoke "https://$host" proxy
phase=complete
record deployed
success=1
echo "CP8 public deployment passed: https://$host/"
echo "Previous public-picks-preview container retained; rollback configuration: $backup/nginx-original.conf"
