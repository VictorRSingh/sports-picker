#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $EUID == 0 ]] || { echo "Run using sudo bash cutover-public.sh"; exit 1; }
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
site=/etc/nginx/sites-available/sports.victorsingh.ca
host=sports.victorsingh.ca
[[ "$(readlink -f /etc/nginx/sites-enabled/$host)" == "$site" ]]
[[ "$(docker inspect sports-picker-public --format '{{.Config.Image}}')" == sports-picker-research:public-1 ]]
[[ "$(docker inspect sports-picker-public --format '{{json .NetworkSettings.Ports}}')" == '{"3003/tcp":null}' ]]
curl -fsS --max-time 5 -o /dev/null http://192.168.48.3:3003/research-preview
[[ "$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' http://192.168.48.3:3003/api/research/v1)" == 404 ]]
nginx -t
backup="/root/sports-research-backups/$(date -u +%Y%m%dT%H%M%SZ)-public"
install -d -m 0700 "$backup"
cp -a "$site" "$backup/nginx-original.conf"
fallback(){
    rc=$?
    trap - EXIT
    echo "Verification failed; reverting to maintenance mode."
    install -m 0644 "$here/nginx-maintenance.conf" "$site"
    nginx -t && systemctl reload nginx || echo "ERROR: maintenance reload failed; inspect Nginx immediately."
    exit "$rc"
}
trap fallback EXIT
install -m 0644 "$here/nginx-public.conf" "$site"
nginx -t
systemctl reload nginx
base="https://$host"
request(){ curl --noproxy '*' --resolve "$host:443:127.0.0.1" -sS --max-time 10 "$@"; }
ready=0
for i in $(seq 1 15); do
    if request -D "$backup/headers" -o "$backup/page" "$base/research-preview" && grep -qi '^X-Sports-Release: public-1' "$backup/headers" && grep -q 'Matchup research' "$backup/page"; then ready=1; break; fi
    sleep 1
done
[[ "$ready" == 1 ]]
for path in /research-preview /research-preview/prices /research-preview/saved; do
    code="$(request -o /dev/null -w '%{http_code}' "$base$path")"
    [[ "$code" == 200 ]] || { echo "Unexpected HTTP $code on $path"; exit 1; }
done
for path in /api/research/v1 /api/ai/betting /src.zip; do
    code="$(request -o /dev/null -w '%{http_code}' "$base$path")"
    [[ "$code" == 404 ]] || { echo "Unexpected HTTP $code on $path"; exit 1; }
done
request -o "$backup/saved" "$base/research-preview/saved"
if grep -q 'Persistent research records' "$backup/saved"; then echo "Private ledger exposed"; exit 1; fi
trap - EXIT
echo "Public read-only HTTPS cutover PASS. No login required: $base/"
echo "Previous configuration stored at $backup/nginx-original.conf."
