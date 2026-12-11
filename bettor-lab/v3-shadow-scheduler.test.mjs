import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,mkdir,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {shadowPlan,tickShadow} from './v3-shadow-scheduler.mjs';
import {digest} from './v3-shadow.mjs';
const capture='2026-12-11T22:15:00Z',settlement='2026-12-11T11:45:00Z';
const clock=x=>()=>new Date(x);
async function sandbox(fn){const root=await mkdtemp(join(tmpdir(),'shadow-tick-'));try{await fn(root);}finally{await rm(root,{recursive:true,force:true});}}
function archive(){
 const a={version:'v3-shadow-v1',mode:'research-only',day:'2026-12-10',frozenAt:'2026-12-10T22:13:22Z',sourceDigest:'a'.repeat(64),rows:[{eventId:'1',nbaGameId:'0022600001',startsAt:'2026-12-11T00:00:00Z',homeTeam:'Home',awayTeam:'Away',team:'HOM',playerId:'nba:7',metric:'points',baseline:15,estimate:17.5,active:true,lineup:{recency:'older-status-provisional'},injuries:{teammates:[]}}]};
 return {digest:digest(a),payload:a};
}
async function seed(root,day='2026-12-10'){
 const dir=join(root,day);await mkdir(dir,{mode:0o700});
 const a=archive();if(day!=='2026-12-10'){a.payload.day=day;a.payload.frozenAt=capture;a.payload.rows[0].startsAt='2026-12-12T00:00:00Z';a.digest=digest(a.payload);}
 await writeFile(join(dir,'shadow.json'),JSON.stringify(a),{mode:0o600});return a;
}
test('Toronto windows and pilot expiry',()=>{
 assert.deepEqual(shadowPlan(capture),[{kind:'capture',day:'2026-12-11'}]);
 assert.deepEqual(shadowPlan(settlement),[{kind:'settle',day:'2026-12-10'}]);
 for(const t of ['2026-12-10T22:15:00Z','2026-12-11T22:30:00Z','2026-12-15T22:15:00Z','2026-12-16T11:45:00Z'])assert.deepEqual(shadowPlan(t),[]);
});
test('outside window and existing archive never call provider',()=>sandbox(async root=>{
 const collect=()=>{throw Error('unexpected request');};
 assert.equal((await tickShadow({root,clock:clock('2026-12-11T22:31:00Z'),collect})).state,'outside-window');
 await seed(root,'2026-12-11');
 assert.equal((await tickShadow({root,clock:clock(capture),collect})).actions[0].status,'already-frozen');
}));
test('failed capture records attempt and does not retry',()=>sandbox(async root=>{
 let n=0;const collect=async()=>{n++;throw Error('quota guard');};
 const args={root,clock:clock(capture),collect};
 assert.equal((await tickShadow(args)).actions[0].status,'failed');
 assert.equal((await tickShadow(args)).actions[0].status,'already-attempted');assert.equal(n,1);
}));
test('missing archive and active lock do not call provider',()=>sandbox(async root=>{
 const collect=()=>{throw Error('unexpected request');};
 assert.equal((await tickShadow({root,clock:clock(settlement),collect})).actions[0].status,'no-archive');
 await mkdir(join(root,'.tick-lock'));
 assert.equal((await tickShadow({root,clock:clock(capture),collect})).state,'locked');
}));
test('settlement publishes report and preserves freeze; no duplicate calls',()=>sandbox(async root=>{
 const a=await seed(root);let n=0;
 const collect=async(kind,request)=>{n++;assert.equal(kind,'results');assert.equal(request.events.length,1);return {version:1,source:'PropLine API',observedAt:settlement,events:[{eventId:'1',status:'final',startsAt:'2026-12-11T00:00:00Z',homeTeam:'Home',awayTeam:'Away',homeTricode:'HOM',awayTricode:'AWY',sourceSha256:'b'.repeat(64),players:[{playerId:'nba:7',team:'HOM',minutes:40,metrics:{points:20}}]}]};};
 const args={root,clock:clock(settlement),collect},r=(await tickShadow(args)).actions[0];assert.equal(r.status,'ok');assert.equal(r.settledRows,1);
 const report=JSON.parse(await readFile(join(root,a.payload.day,'reports',r.reportDigest+'.json'),'utf8'));
 assert.equal(report.payload.archiveDigest,a.digest);assert.equal(report.payload.scores.points.variantMAE,2.5);
 assert.equal(JSON.parse(await readFile(join(root,a.payload.day,'shadow.json'),'utf8')).digest,a.digest);
 assert.equal((await tickShadow(args)).actions[0].status,'already-attempted');assert.equal(n,1);
}));
test('late collection cannot create a backdated freeze',()=>sandbox(async root=>{
 let t=capture;const r=await tickShadow({root,clock:()=>new Date(t),collect:async()=>{t='2026-12-11T22:31:00Z';return {};}});
 assert.equal(r.actions[0].status,'failed');assert.match(r.actions[0].reason,/window expired/);
}));
