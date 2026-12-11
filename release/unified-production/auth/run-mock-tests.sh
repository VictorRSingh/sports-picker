#!/usr/bin/env bash
# No deployed app, production DB, credentials, provider calls or published ports.
set -Eeuo pipefail
umask 077
cd "$(dirname "${BASH_SOURCE[0]}")"
[[ $# == 0 && $(id -u) != 0 ]] || exit 2
node_image=$(docker image inspect node:22-slim --format '{{.Id}}')
db_image=$(docker image inspect postgres:17 --format '{{.Id}}')
scratch=$(mktemp -d)
net="" db="" runner=""
cleanup(){ local rc=$?;trap - EXIT INT TERM;set +e
 [[ -z "$runner" ]] || docker rm -fv "$runner" >/dev/null || rc=1
 [[ -z "$db" ]] || docker rm -fv "$db" >/dev/null || rc=1
 [[ -z "$net" ]] || docker network rm "$net" >/dev/null || rc=1
 rm -rf -- "$scratch";exit "$rc"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
mkdir "$scratch/code"
cp package.json schema.sql store.mjs service.mjs discord.mjs test.mjs "$scratch/code/"
# Networked dependency stage sees only candidate source, no credentials or archives.
common=(--pull=never --user "$(id -u):$(id -g)" --cap-drop ALL --security-opt no-new-privileges --read-only --tmpfs /tmp:rw,nosuid,size=256m --memory 1g --pids-limit 128 --cpus 1)
docker run --rm "${common[@]}" --network bridge -e HOME=/tmp -e npm_config_cache=/tmp/npm-cache -e npm_config_registry=https://registry.npmjs.org/ -e npm_config_userconfig=/tmp/user.npmrc -e npm_config_globalconfig=/tmp/global.npmrc -e npm_config_fetch_retries=0 --mount "type=bind,src=$scratch/code,dst=/work" -w /work "$node_image" npm install --ignore-scripts --no-audit --no-fund
docker run --rm "${common[@]}" --network bridge -e HOME=/tmp -e npm_config_cache=/tmp/npm-cache -e npm_config_registry=https://registry.npmjs.org/ -e npm_config_userconfig=/tmp/user.npmrc -e npm_config_globalconfig=/tmp/global.npmrc -e npm_config_fetch_retries=0 --mount "type=bind,src=$scratch/code,dst=/work" -w /work "$node_image" npm audit --omit=dev --audit-level=high
python3 - "$scratch" <<'PY'
import pathlib,secrets,sys
p=pathlib.Path(sys.argv[1]);admin=secrets.token_hex(32);app=secrets.token_hex(32)
(p/'db.env').write_text('POSTGRES_PASSWORD='+admin+'\nPOSTGRES_DB=sp_auth_test\n')
(p/'app.env').write_text('P3_TEST_ONLY=1\nPGHOST=auth-db\nPGPORT=5432\nPGDATABASE=sp_auth_test\nPGUSER=sp_auth_app\nPGPASSWORD='+app+'\n')
(p/'role.sql').write_text("CREATE ROLE sp_auth_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION PASSWORD '"+app+"';\nREVOKE ALL ON DATABASE sp_auth_test FROM PUBLIC;\nGRANT CONNECT ON DATABASE sp_auth_test TO sp_auth_app;\n")
PY
net=$(docker network create --internal "sp-auth-p3-test-$$")
db=$(docker create --pull=never --network "$net" --network-alias auth-db --memory 768m --pids-limit 128 --cpus 1 --env-file "$scratch/db.env" "$db_image")
docker start "$db" >/dev/null
ready=0
for i in {1..40};do
 if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres -d sp_auth_test >/dev/null 2>&1;then ready=1;break;fi
 sleep 1
done
[[ "$ready" == 1 ]]
docker exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d sp_auth_test < "$scratch/role.sql"
docker exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d sp_auth_test < "$scratch/code/schema.sql"
docker exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d sp_auth_test <<'SQL'
INSERT INTO owner_auth.principals(provider,subject,role,active) VALUES('discord','111111111111111111','owner',true),('discord','222222222222222222','viewer',true);
SQL
runner=$(docker create "${common[@]}" --network "$net" --env-file "$scratch/app.env" --mount "type=bind,src=$scratch/code,dst=/work,readonly" -w /work "$node_image" node --test test.mjs)
docker start -a "$runner"
# Verify actual disable/revocation under the migration owner, not the app role.
docker exec -i "$db" psql -X -q -v ON_ERROR_STOP=1 -U postgres -d sp_auth_test <<'SQL'
BEGIN;
UPDATE owner_auth.principals SET active=false WHERE subject='111111111111111111';
UPDATE owner_auth.sessions SET revoked_at=clock_timestamp() WHERE principal_id IN (SELECT id FROM owner_auth.principals WHERE subject='111111111111111111') AND revoked_at IS NULL;
COMMIT;
SQL
[[ "$(docker inspect "$runner" --format '{{.State.ExitCode}}')" == 0 ]]
docker run --rm "${common[@]}" --network "$net" --env-file "$scratch/app.env" --mount "type=bind,src=$scratch/code,dst=/work,readonly" -w /work "$node_image" node --input-type=module -e 'import pg from "pg";import {AuthStore} from "./store.mjs";import assert from "node:assert/strict";const p=new pg.Pool();try{assert.equal(await new AuthStore(p).issue("111111111111111111"),null);assert.equal((await p.query("SELECT count(*)::int n FROM owner_auth.sessions WHERE revoked_at IS NULL")).rows[0].n,0);console.log("Owner disable and global session revocation passed")}finally{await p.end()}'
printf 'Candidate lockfile SHA256: ';sha256sum "$scratch/code/package-lock.json" | cut -d' ' -f1
echo 'P3 mock database and authorization tests passed; no production deployment or real Discord login.'
