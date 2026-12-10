import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const file=new URL('./deploy-shadow-preview.sh',import.meta.url);
const s=await readFile(file,'utf8');
test('deployment script parses and defaults to no cutover',()=>{
 execFileSync('bash',['-n',file.pathname]);
 assert.ok(s.includes('mode="${1:---check}"'.replace('\\','')));
 assert.ok(s.indexOf('if [[ "$mode" == --check ]]')<s.indexOf('cutover=1'));
});
test('isolated candidate and disabled desktop gate checked before cutover',()=>{
 assert.match(s,/--network none/);
 assert.match(s,/SPORTS_DESKTOP_RESEARCH=0/);
 assert.match(s,/r\.status!==404/);
 assert.ok(s.indexOf('wait_check "$probe_id" "$check"')<s.indexOf('docker stop "$old"'));
 assert.ok(s.indexOf('wait_check "$gate_id" "$gate_check"')<s.indexOf('docker stop "$old"'));
});
test('only private target, loopback and read-only archive binds',()=>{
 assert.match(s,/name=sports-picker-bettor-lab-private/);
 assert.match(s,/-p 127\.0\.0\.1:3013:3003/);
 assert.match(s,/dst=\/app\/bettor-lab\/\$d,readonly/);
 assert.match(s,/local-shadow/);
 assert.doesNotMatch(s,/docker (?:stop|rm|rename|start) [^\n]*cp14|systemctl|nginx -/i);
});
test('rollback restores exact original identity and checks HTTP',()=>{
 assert.match(s,/docker rename "\$old" "\$name"/);
 assert.match(s,/docker start "\$old"/);
 assert.match(s,/Rollback HTTP verification failed/);
 assert.match(s,/docker rm -f "\$candidate_id"/);
 assert.doesNotMatch(s,/docker rm(?: -f)? "\$old"/);
});
