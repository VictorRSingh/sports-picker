#!/usr/bin/env bash
# P2 compatibility/audit only. No service changes, production credentials, or Git mutation.
set -Eeuo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")/../.."
[[ $# == 0 && $(id -u) != 0 ]] || exit 2
[[ "$(git rev-parse --short=7 HEAD)" == ee1294c ]]
git diff --quiet
git diff --cached --quiet
base=$(docker image inspect node:22-slim --format '{{.Id}}')
[[ "$base" =~ ^sha256:[a-f0-9]{64}$ ]]
projection="$HOME/.local/share/sports-picker-data/public-projection"
root="$PWD/bettor-lab"
[[ -f "$projection/research.json" && ! -L "$projection" ]]
for d in local-morning-runs local-workflow local-retrospective local-shadow;do [[ -d "$root/$d" && ! -L "$root/$d" ]];done
report_root="$HOME/.local/share/sports-picker-framework-audit"
mkdir -p -m 700 "$report_root"
python3 - "$report_root" <<'PY'
import os,stat,sys
s=os.lstat(sys.argv[1])
assert stat.S_ISDIR(s.st_mode) and s.st_uid==os.getuid() and not s.st_mode&0o077
PY
report=$(mktemp -d "$report_root/p2-XXXXXXXX")
scratch=$(mktemp -d)
probe=""
cleanup(){ local rc=$?;trap - EXIT INT TERM;set +e
 if [[ -n "$probe" ]];then docker rm -f "$probe" >/dev/null || rc=1;fi
 rm -rf -- "$scratch"
 printf 'P2 evidence: %s (exit %s)\n' "$report" "$rc"
 exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir "$scratch/candidate" "$scratch/baseline" "$scratch/tests"
python3 release/unified-dev/stage.py "$scratch/candidate" > "$report/source-manifest.json"
cp "$scratch/candidate/package.json" "$scratch/candidate/package-lock.json" "$scratch/baseline/"
cp "$scratch/baseline/package.json" "$report/baseline-package.json"
cp "$scratch/baseline/package-lock.json" "$report/baseline-package-lock.json"
printf '%s\n' "$base" > "$report/base-image-id.txt"
printf '%s\n' "$(git rev-parse HEAD)" > "$report/git-head.txt"
common=(--rm --pull=never --user "$(id -u):$(id -g)" --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,nosuid,size=768m --pids-limit 256 --memory 4g --cpus 2 -e HOME=/tmp -e NEXT_TELEMETRY_DISABLED=1 -e npm_config_registry=https://registry.npmjs.org/ -e npm_config_cache=/tmp/npm-cache -e npm_config_userconfig=/tmp/npm-user.npmrc -e npm_config_globalconfig=/tmp/npm-global.npmrc -e npm_config_fund=false -e npm_config_fetch_retries=0)
run(){ local net=$1 work=$2;shift 2;docker run "${common[@]}" --network "$net" --mount "type=bind,src=$work,dst=/work" -w /work "$base" "$@"; }
run none "$scratch/candidate" sh -c 'node --version && npm --version' > "$report/runtime.txt"
cp release/unified-dev/{auth-core.ts,auth.test.mjs,shadow-view.ts,shadow-view.test.mjs,player-image.ts,player-image.test.mjs,performance-view.ts,performance-view.test.mjs} "$scratch/tests/"
run none "$scratch/tests" node --experimental-strip-types --test auth.test.mjs shadow-view.test.mjs player-image.test.mjs performance-view.test.mjs | tee "$report/unit-tests.log"
# Record official registry metadata for exact reviewed candidate versions. No latest-tag installs.
for spec in next@16.5.1 react@19.3.1 react-dom@19.3.1;do
 run bridge "$scratch/baseline" npm view "$spec" version engines peerDependencies dist.integrity --json > "$report/$spec.json"
done
audit(){ local name=$1 work=$2 scope=$3;local rc=0
 local opts=();[[ "$scope" != runtime ]] || opts+=(--omit=dev)
 run bridge "$work" npm audit --package-lock-only --json "${opts[@]}" > "$report/$name-$scope-audit.json" 2> "$report/$name-$scope-audit.stderr" || rc=$?
 printf '%s\n' "$rc" > "$report/$name-$scope-audit.exit"
 python3 - "$report/$name-$scope-audit.json" "$rc" <<'PY'
import json,sys
d=json.load(open(sys.argv[1]))
v=d.get('metadata',{}).get('vulnerabilities')
if sys.argv[2] not in ('0','1') or not isinstance(v,dict) or 'error' in d or not all(isinstance(v.get(k),int) for k in ('info','low','moderate','high','critical','total')):
    raise SystemExit('Audit unavailable or invalid; no clean-security claim')
print(sys.argv[1].split('/')[-1],v)
PY
}
audit baseline "$scratch/baseline" runtime
audit baseline "$scratch/baseline" full
python3 - "$scratch/candidate/package.json" <<'PY'
import json,pathlib,sys
p=pathlib.Path(sys.argv[1]);d=json.loads(p.read_text())
assert d['dependencies']=={'next':'15.5.29','react':'19.2.9','react-dom':'19.2.9'}
d['dependencies'].update(next='16.5.1',react='19.3.1',**{'react-dom':'19.3.1'})
# Preserve existing PostCSS override and use Webpack initially to isolate framework changes.
d['scripts']['build']='next build --webpack'
p.write_text(json.dumps(d,indent=2)+'\n')
PY
# Lock resolution and package download take place only in disposable staged files.
# No lifecycle scripts, credentials, source repository or private data in networked containers.
run bridge "$scratch/candidate" npm install --package-lock-only --ignore-scripts --no-audit
cp "$scratch/candidate/package.json" "$report/candidate-package.json"
cp "$scratch/candidate/package-lock.json" "$report/candidate-package-lock.json"
python3 - "$scratch/candidate/package-lock.json" <<'PY'
import json,sys,urllib.parse
p=json.load(open(sys.argv[1]))['packages']
for name,entry in p.items():
    if not name:continue
    url=urllib.parse.urlparse(entry.get("resolved",""))
    if url.scheme!="https" or url.netloc!="registry.npmjs.org" or not entry.get("integrity","").startswith(("sha512-","sha1-","sha256-","sha384-")) or entry.get("link"):
        raise SystemExit("Unapproved package source or missing integrity: "+name)
for name,version in {"next":"16.5.1","react":"19.3.1","react-dom":"19.3.1"}.items():
    assert p["node_modules/"+name]["version"]==version
PY
audit candidate "$scratch/candidate" runtime
audit candidate "$scratch/candidate" full
run bridge "$scratch/candidate" npm ci --ignore-scripts --no-audit
run none "$scratch/candidate" npm ls next react react-dom typescript postcss --all --json > "$report/resolved-versions.json"
run none "$scratch/candidate" npm sbom --sbom-format cyclonedx > "$report/candidate-sbom.json"
# Offline build: no access to host auth configuration or private archives.
run none "$scratch/candidate" npm run build 2>&1 | tee "$report/build.log"
[[ -f "$scratch/candidate/.next/standalone/server.js" && -d "$scratch/candidate/.next/static" ]]
mkdir -p "$scratch/candidate/.next/standalone/.next"
cp -a "$scratch/candidate/.next/static" "$scratch/candidate/.next/standalone/.next/static"
for d in local-morning-runs local-workflow local-retrospective local-shadow;do mkdir -p "$scratch/candidate/.next/standalone/bettor-lab/$d";done
# Use the existing verified UI smoke contract and a disposable credential.
# Only this offline container sees the existing read-only data mounts.
python3 - "$scratch" <<'PY'
import pathlib,secrets,hashlib,sys
p=pathlib.Path(sys.argv[1]);password=secrets.token_urlsafe(32);salt=secrets.token_bytes(16)
digest=hashlib.scrypt(password.encode(),salt=salt,n=32768,r=8,p=1,dklen=32,maxmem=64*1024*1024)
(p/'password').write_text(password)
(p/'smoke.env').write_text('SPORTS_UNIFIED_PASSWORD_SCRYPT='+salt.hex()+':'+digest.hex()+'\nSPORTS_UNIFIED_SESSION_KEY='+secrets.token_hex(32)+'\n')
PY
args=(--pull=never --network none --user "$(id -u):$(id -g)" --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,nosuid,size=64m --pids-limit 256 --memory 2g --cpus 2 --env-file "$scratch/smoke.env" -e NODE_ENV=production -e NEXT_TELEMETRY_DISABLED=1 -e PORT=3003 -e HOSTNAME=127.0.0.1 -e SPORTS_UNIFIED_DEV=1 -e SPORTS_RESEARCH_PRIVATE_PREVIEW=1 -e SPORTS_DESKTOP_RESEARCH=0 -e SPORTS_RESEARCH_PROJECTION=/projection/research.json --mount "type=bind,src=$projection,dst=/projection,readonly" --mount "type=bind,src=$scratch/candidate/.next/standalone,dst=/app,readonly" --mount "type=bind,src=$PWD/release/unified-dev/smoke.mjs,dst=/smoke.mjs,readonly" -w /app)
for d in local-morning-runs local-workflow local-retrospective local-shadow;do args+=(--mount "type=bind,src=$root/$d,dst=/app/bettor-lab/$d,readonly");done
probe=$(docker create "${args[@]}" "$base" node server.js)
docker start "$probe" >/dev/null
ready=0
for i in {1..30};do
 if docker exec "$probe" node -e 'fetch("http://127.0.0.1:3003/owner-login").then(r=>{if(r.status!==200)process.exit(1)}).catch(()=>process.exit(1))';then ready=1;break;fi
 sleep 1
done
[[ "$ready" == 1 ]]
docker exec -i "$probe" node /smoke.mjs < "$scratch/password" | tee "$report/smoke.log"
docker rm -f "$probe" >/dev/null;probe=""
git diff --quiet
git diff --cached --quiet
python3 - "$report" <<'PY'
import pathlib,json,sys
p=pathlib.Path(sys.argv[1])
audits={k:json.loads((p/(k+'-audit.json')).read_text())['metadata']['vulnerabilities'] for k in ('baseline-runtime','baseline-full','candidate-runtime','candidate-full')}
d={'mode':'compatibility-only','build':'passed','smoke':'passed','audits':audits,'productionAuthorized':False,'gate':'pending: review advisories, upcoming patches, base image scan and independent QA'}
(p/'summary.json').write_text(json.dumps(d,indent=2)+'\n')
print(json.dumps(d,indent=2))
PY
echo 'P2 candidate compatibility verified only; no deployment, live container changes, or Git commit.'
