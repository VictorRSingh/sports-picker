#!/usr/bin/env bash
# Interactive administrator operation. No password stored in repo or command arguments.
set -euo pipefail
umask 077
[[ $EUID == 0 ]] || { echo "Run from your SSH terminal using sudo bash cutover.sh"; exit 1; }
[[ -t 0 ]] || { echo "Interactive terminal required"; exit 1; }
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
site=/etc/nginx/sites-available/sports.victorsingh.ca
enabled=/etc/nginx/sites-enabled/sports.victorsingh.ca
auth=/etc/nginx/sports-research.htpasswd
host=sports.victorsingh.ca
[[ "$(readlink -f "$enabled")" == "$site" && -f "$site" ]]
nginx -t
curl -fsS --max-time 5 -o /dev/null http://192.168.48.2:3003/research-preview
[[ "$(curl -sS --max-time 5 -o /dev/null -w '%{http_code}' http://192.168.48.2:3003/api/ai/betting)" == 404 ]]
[[ "$(docker inspect sports-picker-private-preview --format '{{.Config.Image}}')" == sports-picker-research:release-1 ]]
[[ "$(docker inspect sports-picker-private-preview --format '{{json .NetworkSettings.Ports}}')" == '{"3003/tcp":null}' ]]
backup="/root/sports-research-backups/$(date -u +%Y%m%dT%H%M%SZ)"
install -d -m 0700 "$backup"
cp -a "$site" "$backup/nginx-original.conf"
if [[ ! -e "$auth" ]]; then
    echo "Create the password for username sports (use a unique strong password)."
    hash="$(openssl passwd -6)"
    [[ "$hash" == '$6$'* ]]
    temp="$(mktemp /etc/nginx/.sports-auth.XXXXXX)"
    printf 'sports:%s\n' "$hash" > "$temp"
    unset hash
    chown root:www-data "$temp"
    chmod 0640 "$temp"
    mv -T "$temp" "$auth"
else
    [[ -f "$auth" && ! -L "$auth" && "$(stat -c '%U:%G:%a' "$auth")" == root:www-data:640 ]]
    echo "Existing password file preserved."
fi
fallback(){
    local rc=$?
    trap - EXIT
    echo "Cutover verification failed; switching this domain to maintenance, not the legacy service."
    install -m 0644 "$here/nginx-maintenance.conf" "$site"
    if nginx -t && systemctl reload nginx; then
        echo "Maintenance configuration loaded. Original config saved at $backup/nginx-original.conf."
    else
        echo "ERROR: maintenance reload failed; existing Nginx state requires immediate administrator attention."
    fi
    exit "$rc"
}
trap fallback EXIT
install -m 0644 "$here/nginx-private.conf" "$site"
nginx -t
systemctl reload nginx
base="https://$host"
for path in / /research-preview /research-preview/saved /api/research/v1 /_next/static/probe; do
    code="$(curl --noproxy '*' --resolve "$host:443:127.0.0.1" -sS --max-time 10 -o /dev/null -w '%{http_code}' "$base$path")"
    [[ "$code" == 401 ]] || { echo "Unexpected unauthenticated HTTP $code on $path"; exit 1; }
done
echo "Unauthenticated routes correctly return 401. Enter your password again for the HTTPS verification."
verified=0
for attempt in 1 2 3; do
    code="$(curl --noproxy '*' --resolve "$host:443:127.0.0.1" --user sports -sS --max-time 15 -o /dev/null -w '%{http_code}' "$base/research-preview")"
    if [[ "$code" == 200 ]]; then verified=1; break; fi
    echo "Authenticated check returned HTTP $code."
done
[[ "$verified" == 1 ]]
trap - EXIT
echo "Authenticated HTTPS cutover PASS. Open $base/ and log in as sports."
echo "Backup: $backup (do not publicly restore the legacy config)."
