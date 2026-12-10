import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
test('shadow page checks both private flags and archive integrity',async()=>{
 const s=await read('src/app/research-preview/bettor-lab/shadow/page.tsx');
 assert.match(s,/SPORTS_RESEARCH_PRIVATE_PREVIEW!=="1"\|\|process\.env\.SPORTS_DESKTOP_RESEARCH!=="1"/);
 assert.match(s,/notFound\(\)/);assert.match(s,/e\.digest!==hash\(e\.payload\)/);assert.match(s,/r\.archiveDigest!==digest/);
 assert.match(s,/q\.day&&date\.test\(q\.day\)&&days\.includes\(q\.day\)/);
});
test('private release includes shadow page and explicitly excludes it from public',async()=>{
 const s=await read('release/research-only/stage.py');
 assert.match(s,/"bettor-lab\/retrospective\/page\.tsx","bettor-lab\/shadow\/page\.tsx"/);
 assert.match(s,/\(dest\/"src\/app\/research-preview\/bettor-lab\/shadow"\)\.exists\(\)/);
 assert.match(await read('bettor-lab/.gitignore'),/^local-shadow\/$/m);
});
test('dashboard labels unknowns and never fabricates performance results',async()=>{
 const s=await read('src/app/research-preview/bettor-lab/shadow/page.tsx');
 for(const label of ['Frozen observations','Settlement progress','Baseline comparison','No comparative results yet','missing injury reports are unknown','No sample or invented results','Not a V2 strategy backtest'])assert.ok(s.includes(label),label);
 assert.match(s,/r\.settledRows\+r\.unresolvedRows!==r\.frozenRows/);
 assert.match(s,/v\.n>r\.settledRows/);
});
test('publisher binds reports to immutable archive and refuses replacement',async()=>{
 const s=await read('bettor-lab/v3-shadow-publish.mjs');
 assert.match(s,/verifyArchive\(envelope\)/);
 assert.match(s,/p\.archiveDigest!==envelope\.digest/);
 assert.match(s,/await link\(tmp,dest\)/);
 assert.match(s,/different archive already exists/);
 assert.match(s,/mode:0o600/);
});

test('workflow-only dates do not hide the latest frozen archive',async()=>{
 const s=await read('src/app/research-preview/bettor-lab/shadow/page.tsx');
 assert.ok(s.includes('for(const day of candidates)if((await files(join(root,day))).includes("shadow.json"))days.push(day)'));
 assert.ok(s.indexOf('includes("shadow.json")')<s.indexOf('days[0]'));
});
