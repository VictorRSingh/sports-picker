#!/usr/bin/env bash
# Read-only inspection of expected CP8 preconditions; no service or config changes.
set -u
host=sports.victorsingh.ca
site=/etc/nginx/sites-available/$host
enabled=/etc/nginx/sites-enabled/$host
image=sha256:ab9d03e7b137269125de878d022aef22fc175136f9a746d9988977414b7ca0e7
digest=b15c81d7357c1939ea89e3cead62d5294ad3d69f16ea90cac3f9239dec95a0c4
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo="$(cd "$here/../.." && pwd)"
out="$repo/data-foundation/cache/cp8-diagnostics.txt"
if [[ $EUID != 0 ]]; then echo "Run with sudo"; exit 1; fi
{
    printf 'Enabled site target: '; readlink -f "$enabled" || true
    if [[ -f "$site" && ! -L "$site" ]]; then echo 'Site file: regular'; else echo 'Site file: missing or symlink'; fi
    if cmp -s "$site" "$here/nginx-public.conf"; then echo 'Config comparison: exact'; else echo 'Config comparison: differs'; fi
    echo 'Current release and upstream directives:'
    grep -E '^[[:space:]]*(proxy_pass|add_header X-Sports-Release|auth_basic|server_name)[[:space:]]' "$site" 2>/dev/null || true
    printf 'Candidate image: '; docker image inspect "$image" --format '{{.Id}}' || true
    printf 'Candidate digest label: '; docker image inspect "$image" --format '{{index .Config.Labels "sports-picker.release.source-sha256"}}' || true
    printf 'Candidate mode label: '; docker image inspect "$image" --format '{{index .Config.Labels "sports-picker.release.mode"}}' || true
    echo 'Sports Picker containers:'
    docker ps -a --filter name=sports-picker --format '{{.Names}} | {{.Image}} | {{.Status}} | {{.Ports}}' || true
    printf 'Previous container running: '; docker inspect sports-picker-public --format '{{.State.Running}}' || true
    printf 'Previous container image reference: '; docker inspect sports-picker-public --format '{{.Config.Image}}' || true
    printf 'Previous container image ID: '; docker inspect sports-picker-public --format '{{.Image}}' || true
    printf 'Previous port mapping: '; docker inspect sports-picker-public --format '{{json .NetworkSettings.Ports}}' || true
    printf 'Previous network: '; docker inspect sports-picker-public --format '{{range $k,$v := .NetworkSettings.Networks}}{{println $k $v.IPAddress}}{{end}}' || true
    printf 'HTTPS status and release: '
    curl --noproxy '*' --resolve "$host:443:127.0.0.1" -sS --max-time 10 -D - -o /dev/null "https://$host/research-preview" | grep -Ei '^(HTTP/|X-Sports-Release:)' || true
} 2>&1 | tee "$out"
chown --reference="$(dirname "$out")" "$out"
chmod 0600 "$out"
