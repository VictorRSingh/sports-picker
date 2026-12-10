import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {simulate,settle} from './engine.mjs';
import {capture,appendSettlement,readSettlements,report} from './ledger.mjs';

const day1='2026-12-01',day2='2026-12-02';
const snap=(day)=>({asOf:`${day}T12:00:00Z`,sourceId:'fixture',candidates:[]});
const runFor=day=>simulate(snap(day));
const settled=day=>settle(runFor(day),[]);
async function store(t){const root=await mkdtemp(join(tmpdir(),'bl3-ledger-'));t.after(()=>rm(root,{recursive:true,force:true}));return root;}

test('exclusive atomic capture preserves engine envelope and rejects replacement',async t=>{
 const root=await store(t),s=snap(day1),r=simulate(s);await capture(root,day1,s,r);
 await assert.rejects(capture(root,day1,s,r));
 const saved=JSON.parse(await readFile(join(root,day1,'capture.json'),'utf8'));assert.deepEqual(saved.payload,{day:day1,snapshot:s,run:r});
});

test('concurrent same-day captures have one winner and no partial final file',async t=>{
 const root=await store(t),s=snap(day1),r=simulate(s),out=await Promise.allSettled([capture(root,day1,s,r),capture(root,day1,s,r)]);
 assert.equal(out.filter(x=>x.status==='fulfilled').length,1);const saved=JSON.parse(await readFile(join(root,day1,'capture.json'),'utf8'));assert.ok(saved.payload.run.tickets);
});

test('append-only settlement revisions are chained, duplicate-protected and tamper checked',async t=>{
 const root=await store(t),s=snap(day1),r=simulate(s);await capture(root,day1,s,r);
 const first=settled(day1);const a=await appendSettlement(root,day1,first);await assert.rejects(appendSettlement(root,day1,first),/duplicate/);
 const second={...first,revisionNote:'manual replay'};const b=await appendSettlement(root,day1,second);assert.equal(b.previousDigest,a.digest);assert.deepEqual((await readSettlements(root,day1)).map(x=>x.revision),[1,2]);
 const file=join(root,day1,'settlements','000002.json'),data=JSON.parse(await readFile(file,'utf8'));data.payload.report.mode='altered';await writeFile(file,JSON.stringify(data));await assert.rejects(readSettlements(root,day1),/integrity/);
});

test('reports sort days, use latest revision, and expose pending/resolved virtual units by profile',async t=>{
 const root=await store(t);
 for(const day of [day2,day1]){const s=snap(day),r=simulate(s);await capture(root,day,s,r);await appendSettlement(root,day,settle(r,[]));}
 const x=await report(root);assert.deepEqual(x.daysIncluded.map(d=>d.day),[day1,day2]);
 assert.ok(x.profiles.every(p=>p.virtualUnitStake===1&&p.pendingExposure===0&&p.resolvedExposure===0));
 const control=x.profiles.find(p=>p.profile==='control');assert.equal(control.noBets,2);
});

test('unresolved tickets remain pending exposure; bad dates and traversal are rejected',async t=>{
 const root=await store(t),s=snap(day1),r=simulate(s);await capture(root,day1,s,r);const pending={...settle(r,[]),tickets:r.tickets.map((t,i)=>i===0?{...t,state:'virtual-ticket',result:'unresolved',stake:1,net:null,legs:[{eventId:'e',playerId:'p',metric:'points',side:'over',line:1.5,result:'unresolved'}],combinedOdds:2}:{...t,result:'no-bet',net:0})};await appendSettlement(root,day1,pending);
 const x=await report(root);assert.equal(x.profiles.find(p=>p.profile==='conservative').pendingExposure,1);
 await assert.rejects(capture(root,'../escape',s,r),/invalid day/);await assert.rejects(appendSettlement(root,day1,{mode:'simulation-only',runDigest:'x',tickets:[]}),/mismatch/);
});

test('digest mismatch rejects modified captures',async t=>{
 const root=await store(t),s=snap(day1),r=simulate(s);await capture(root,day1,s,r);const file=join(root,day1,'capture.json'),v=JSON.parse(await readFile(file,'utf8'));v.payload.run.sourceId='changed';await writeFile(file,JSON.stringify(v));await assert.rejects(report(root),/digest/);
});
