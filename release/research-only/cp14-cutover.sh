#!/usr/bin/env bash
# Explicit owner-run CP14 cutover, pinned to the tested rehearsal image.
# Retains the verified CP13 container for rollback.
set -Eeuo pipefail
umask 077
[[ $EUID == 0 ]] || { echo "Run with sudo bash release/research-only/cp14-cutover.sh"; exit 1; }
[[ $# == 0 ]]
host=sports.victorsingh.ca
site=/etc/nginx/sites-available/$host
enabled=/etc/nginx/sites-enabled/$host
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
projection=/home/victor/.local/share/sports-picker-data/public-projection
candidate=sports-picker-public-cp14
image=sha256:416ed32b8cabd18f1495f4a79b9cdde19f7de16e0889e2194c54f68b21537f81
digest=a6cf04cb5794408a0a046e9e6f2ddcbb188e57f780b73e80de2238419a9d714e
previous=sports-picker-public-cp13
receipt="$repo/data-foundation/cache/cp14-cutover-status.json"
exec 9>/run/lock/sports-picker-cp8-cutover.lock
# Also serialize future public cutovers with the shared release lock.
exec 7>/run/lock/sports-picker-public-cutover.lock
flock -n 7
flock -n 9
backup="/root/sports-research-backups/$(date -u +%Y%m%dT%H%M%SZ)-cp14"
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
coverage=Path(backup)/"coverage.json"
if coverage.is_file():data["coverage"]=json.loads(coverage.read_text())
# Keep receipt writable by the owner, not root-owned.
fd,tmp=tempfile.mkstemp(prefix=".cp14-cutover-",dir=p.parent)
with os.fdopen(fd,"w") as f:json.dump(data,f,indent=2)
owner=p.parent.stat();os.chown(tmp,owner.st_uid,owner.st_gid);os.chmod(tmp,0o600);os.replace(tmp,p)
PY
}
request(){ curl --noproxy '*' --resolve "$host:443:127.0.0.1" --silent --show-error --max-time 15 "$@"; }
old_healthy(){
    local code
    code="$(request -D "$backup/old-check.headers" -o "$backup/old-check.html" -w '%{http_code}' "https://$host/research-preview")"
    [[ "$code" == 200 ]] && grep -qi '^X-Sports-Release: cp13-public' "$backup/old-check.headers" && grep -q 'Build Your Picks' "$backup/old-check.html"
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
    echo "CP14 not deployed. Failed phase: $phase. Backup/diagnostics: $backup"
    exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
# Refuse unknown proxy configuration, unknown current deployment, or tag mismatch.
[[ "$(readlink -f "$enabled")" == "$site" && -f "$site" && ! -L "$site" ]]
phase=proxy_config
# Only the exact, previously accepted CP13 proxy is eligible for rollback.
prior=/root/sports-research-backups/20261207T062922Z-cp13/nginx-candidate.conf
[[ -f "$prior" && ! -L "$prior" ]]
cmp -s "$site" "$prior" || { echo "Current proxy differs from accepted CP13 config; no changes made."; exit 1; }
sed -e 's|proxy_pass http://192.168.48.3:3003;|proxy_pass http://192.168.48.8:3003;|' -e 's|X-Sports-Release "public-1"|X-Sports-Release "cp13-public"|' "$here/nginx-public.conf" > "$backup/expected-cp13.conf"
cmp -s "$site" "$backup/expected-cp13.conf"
phase=candidate_image
[[ "$(docker image inspect "$image" --format '{{.Id}}')" == "$image" ]]
[[ "$(docker image inspect "$image" --format '{{index .Config.Labels "sports-picker.release.source-sha256"}}')" == "$digest" ]]
[[ "$(docker image inspect "$image" --format '{{index .Config.Labels "sports-picker.release.mode"}}')" == public ]]
phase=previous_container
[[ "$(docker inspect "$previous" --format '{{.State.Running}}')" == true ]]
[[ "$(docker inspect "$previous" --format '{{index .Config.Labels "sports-picker.release.mode"}}')" == public ]]
oldimage="$(docker inspect "$previous" --format '{{.Image}}')"
[[ "$oldimage" == sha256:adca12863e178d2a848684ae2a92c182740ea4364946ccc0db399ea50108fbef ]]
[[ "$(docker inspect "$previous" --format '{{json .NetworkSettings.Ports}}')" == '{"3003/tcp":null}' ]]
if docker container inspect "$candidate" >/dev/null 2>&1; then echo "Candidate name already exists; inspect it before retrying."; exit 1; fi
phase=previous_https
nginx -t
phase=previous_https
wait_old
for p in /api/research/v1 /api/ai/betting /src.zip; do
    [[ "$(request -o /dev/null -w '%{http_code}' "https://$host$p")" == 404 ]]
done
cp -a "$site" "$backup/nginx-original.conf"
# Check data and mount without printing any private records or container environment.
phase=projection_integrity
# Hold the publisher lock so validation and live checks see a consistent bundle.
[[ -f "$(dirname "$projection")/.public-projection.lock" ]]
exec 8<"$(dirname "$projection")/.public-projection.lock"
flock -sn 8
python3 - "$projection" "$repo/data-foundation/cache/public-projection-status.json" "$backup/real-routes.txt" <<'PY'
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
# Validate bounded roster game history and find two real, non-fixture routes.
import re,math,urllib.parse
def valid(v):return type(v) in (int,float) and math.isfinite(v)
roster=None
feed_route=None
count=0
for e in r["events"]:
    assert e["league"] in ("NBA","NFL") and re.fullmatch(r"[0-9]{1,24}",e["event_id"])
    for player in e["players"]:
        h=player["recent_observations"]
        assert isinstance(h,list) and len(h)<=15
        for row in h:
            assert set(row)=={"date","team","metrics"} and row["date"]<e["history_as_of_exclusive"] and row["team"]==player["team"]
            assert set(row["metrics"])==set(player["performance"])
            assert all(v is None or valid(v) for v in row["metrics"].values())
        if h and any(valid(v) for row in h for v in row["metrics"].values()):
            count+=1
            pid=player["provider_player_id"]
            if roster is None and re.fullmatch(r"(?:nba|espn):[0-9]{1,24}",pid):
                roster="/research-preview?"+urllib.parse.urlencode({"league":e["league"],"event":e["event_id"],"player":pid,"date":e["game_date"],"view":"roster"})
                feed_route="/research-preview?"+urllib.parse.urlencode({"league":e["league"],"event":e["event_id"],"date":e["game_date"]})
assert roster and count>0,"No valid new roster histories"
odds=json.loads((p/"odds.json").read_text())
market=None
preferred_market=None
priced_home=None
from collections import defaultdict
contexts={(e["league"],e["event_id"],p["provider_player_id"]):p for e in c["events"] for p in e["players"]}
rosters={(e["league"],e["event_id"],p["provider_player_id"]):p for e in r["events"] for p in e["players"]}
groups=defaultdict(list)
for f in odds["feeds"]:
    league={"basketball_nba":"NBA","football_nfl":"NFL"}.get(f["sport"])
    for q in f["rows"]:
        if league and re.fullmatch(r"[0-9]{1,24}",q["event_id"]) and re.fullmatch(r"(?:nba|espn):[0-9]{1,24}",q.get("player_id") or ""):
            groups[(league,q["event_id"],q["player_id"],q["metric"])].append(q)
            if market is None:market="/research-preview/prices?"+urllib.parse.urlencode({"league":league,"event":q["event_id"],"player":q["player_id"]})
coverage={"priced_player_stat_groups":len(groups),"roster_matched_groups":0,"five_game_pregame_over_groups":0,"five_game_pregame_under_groups":0}
for (league,event,pid,metric),quotes in groups.items():
    key=(league,event,pid)
    if key in rosters:coverage["roster_matched_groups"]+=1
    ctx=contexts.get(key,{})
    values=[row.get("metrics",{}).get(metric) for row in ctx.get("recent_observations",[])[-5:]]
    if sum(valid(v) for v in values)<5:continue
    for side in ("over","under"):
        snapshots=defaultdict(set)
        for q in quotes:
            if q.get("live") is False and q["side"]==side:
                snapshots[(q["bookmaker"],q["line"],q["fetched_at"],q.get("source_updated_at"))].add(q["quote_id"])
        if any(len(v)==1 for v in snapshots.values()):
            coverage["five_game_pregame_"+side+"_groups"]+=1
            if preferred_market is None and side=="over":
                preferred_market="/research-preview/prices?"+urllib.parse.urlencode({"league":league,"event":event,"player":pid})
                priced_home="/research-preview?"+urllib.parse.urlencode({"league":league,"event":event})
market=preferred_market or market
Path(sys.argv[3]).with_name("coverage.json").write_text(json.dumps(coverage))
print("Actual quote/history coverage:",json.dumps(coverage))
assert market and priced_home,"No eligible priced homepage route"
Path(sys.argv[3]).write_text(roster+"\n"+market+"\n"+feed_route+"\n"+priced_home+"\n")
print("Public-only projection and hashes verified; roster entries with eligible history:",count)
PY
mapfile -t real_routes < "$backup/real-routes.txt"
[[ "${#real_routes[@]}" == 4 ]]
phase=network
network="$(docker inspect "$previous" --format '{{range $k,$v := .NetworkSettings.Networks}}{{println $k}}{{end}}')"
[[ "$network" =~ ^[a-zA-Z0-9_.-]+$ && "$network" != bridge && "$network" != host && "$network" != none ]]
[[ "$(docker network inspect "$network" --format '{{.Driver}}')" == bridge ]]
[[ "$(docker inspect "$previous" --format '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}')" == 192.168.48.8 ]]
# Validate the next fixed address before attempting container creation.
docker network inspect "$network" | python3 -c '
import ipaddress,json,sys
n=json.load(sys.stdin)[0]
a=ipaddress.ip_address("192.168.48.9")
assert any(a in ipaddress.ip_network(c["Subnet"]) and a not in (ipaddress.ip_network(c["Subnet"]).network_address,ipaddress.ip_network(c["Subnet"]).broadcast_address) and str(a)!=c.get("Gateway") for c in n["IPAM"]["Config"] if c.get("Subnet")), "Candidate address outside usable subnet"
assert all(str(a)!=c.get("IPv4Address","").split("/")[0] for c in (n.get("Containers") or {}).values()), "Candidate address occupied"
'
# Existing public data owner is the least-privileged reader; never run as root.
uid="$(stat -c %u "$projection")"
gid="$(stat -c %g "$projection")"
[[ "$uid" != 0 ]]
phase=candidate_start
docker run -d --name "$candidate" --network "$network" --ip 192.168.48.9 --restart unless-stopped \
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
[[ "$candidate_ip" == 192.168.48.9 ]]
phase=candidate_readiness
ready=0
for i in $(seq 1 30); do
    if curl --noproxy '*' -fsS --max-time 3 "http://$candidate_ip:3003/research-preview" -o "$backup/candidate.html" && grep -q 'Build Your Picks' "$backup/candidate.html" && ! grep -q 'Research preview unavailable' "$backup/candidate.html"; then ready=1;break;fi
    sleep 1
done
[[ "$ready" == 1 ]]
smoke(){
    local base="$1" transport="$2" p expected code
    local -a args=()
    [[ "$transport" == proxy ]] && args=(--resolve "$host:443:127.0.0.1")
    for p in /research-preview /research-preview/prices /research-preview/saved "${real_routes[@]}"; do
        code="$(curl --noproxy '*' "${args[@]}" -sS --max-time 15 -D "$backup/check.headers" -o "$backup/check.html" -w '%{http_code}' "$base$p")"
        probe_path="$p"; probe_code="$code"; probe_release="$(awk 'tolower($1)=="x-sports-release:" {gsub(/\r/,"",$2); print $2}' "$backup/check.headers")"
        echo "$transport $probe_path HTTP $probe_code release $probe_release"
        [[ "$code" == 200 ]]
        case "$p" in
            /research-preview) expected="Matchup research";;
            /research-preview/prices) expected="Captured sportsbook prices";;
            /research-preview/saved) expected="Research selection tracker";;
            /research-preview\?*view=roster*) expected="Recent game history";;
            /research-preview\?*) expected="Build Your Picks";;
            /research-preview/prices\?*) expected="Build Your Picks";;
        esac
        grep -q "$expected" "$backup/check.html"
        if [[ "$expected" == "Build Your Picks" || "$p" == /research-preview ]]; then grep -q "sp-compact-prop" "$backup/check.html"; grep -q "Historical %" "$backup/check.html"; fi
        if [[ "$p" == /research-preview* ]]; then grep -q "My Picks" "$backup/check.html"; fi
        if [[ "$p" == "${real_routes[3]}" || "$p" == /research-preview ]]; then
            grep -q 'sp-compact-prop' "$backup/check.html"
            grep -q 'Full market research' "$backup/check.html"
            grep -q 'captured quotes' "$backup/check.html"
            if grep -q 'Historical context unavailable or out of sync' "$backup/check.html"; then return 1; fi
            # Require a populated auto-line on a real priced homepage card.
            python3 - "$backup/check.html" <<'PY'
import sys,re
from html.parser import HTMLParser
class Cards(HTMLParser):
    def __init__(self):
        super().__init__()
        self.depth=0
        self.parts=[]
        self.current=[]
    def handle_starttag(self,tag,attrs):
        if tag=="article":
            if self.depth:self.depth+=1
            elif "sp-compact-prop" in dict(attrs).get("class","").split():
                self.depth=1;self.current=[]
    def handle_endtag(self,tag):
        if tag=="article" and self.depth:
            self.depth-=1
            if not self.depth:self.parts.append(" ".join(self.current))
    def handle_data(self,data):
        if self.depth:self.current.append(data)
p=Cards()
p.feed(open(sys.argv[1],encoding="utf8").read())
assert any(re.search(r"\b\d+(?:\.\d+)?\s+Edit",t) and "auto" in t for t in p.parts),"No populated automatic line on real priced homepage"
assert any(re.search(r"\b\d+\s*%",t) for t in p.parts),"No historical percentage on real priced homepage"
print("Actual priced homepage: automatic line and historical rate rendered")
PY
        fi
        if grep -q 'Persistent research records\|Price snapshot unavailable\|Research preview unavailable' "$backup/check.html"; then return 1; fi
        if [[ "$transport" == proxy ]]; then grep -qi '^X-Sports-Release: cp14-public' "$backup/check.headers"; fi
    done
    for p in /api/research/v1 /api/ai/betting /research-preview/models /src.zip /selection-review.json /cp6-model-diagnostics.json; do
        code="$(curl --noproxy '*' "${args[@]}" -sS --max-time 15 -D "$backup/check.headers" -o /dev/null -w '%{http_code}' "$base$p")"
        probe_path="$p"; probe_code="$code"; probe_release="$(awk 'tolower($1)=="x-sports-release:" {gsub(/\r/,"",$2); print $2}' "$backup/check.headers")"
        echo "$transport $probe_path HTTP $probe_code release $probe_release"
        [[ "$code" == 404 ]]
        if [[ "$transport" == proxy ]]; then [[ "$probe_release" == cp14-public ]]; fi
    done
}
phase=candidate_smoke
smoke "http://$candidate_ip:3003" direct
echo "Candidate passed actual-data route tests. Switching only the Sports Picker proxy."
# Change only the two known literals; leave TLS, API denial and request limits intact.
sed -e "s|proxy_pass http://192.168.48.8:3003;|proxy_pass http://$candidate_ip:3003;|" \
    -e 's|X-Sports-Release "cp13-public"|X-Sports-Release "cp14-public"|' \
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
    if [[ "$probe_code" == 200 && "$probe_release" == cp14-public ]] && grep -q "Build Your Picks" "$backup/check.html"; then ready=1; break; fi
    sleep 1
done
[[ "$ready" == 1 ]]
phase=https_smoke
smoke "https://$host" proxy
phase=complete
record deployed
success=1
echo "CP14 public deployment passed: https://$host/"
echo "Previous CP13 container retained; rollback configuration: $backup/nginx-original.conf"
