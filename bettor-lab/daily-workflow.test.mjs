import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {tick} from './daily-workflow.mjs';
import {morningCapture,morningReport} from './morning-run.mjs';
import {capture,readSettlements} from './ledger.mjs';
import {buildFreshSnapshot} from './fresh-source.mjs';
import {simulate} from './engine.mjs';
import {revisedRoot} from './revised-settlement.mjs';
const day='2026-12-08',startsAt='2026-12-09T00:00:00Z';
function source(stamp){
 const quote={sport:'basketball_nba',event_id:'1',player_id:'nba:7',quote_id:'q1',metric:'pts',side:'over',line:'20.5',american_price:-110,bookmaker:'draftkings',home_team:'Home',away_team:'Away',commence_time:startsAt,live:false,fetched_at:stamp,source_updated_at:stamp};
 const game={event_id:1,game_date:day,source_game_id:'0022600001',teams:[{home:true,team:'Home',team_abbr:'HOM',status:'expected',updated_at:stamp,players:[{player_id:'nba:7',status:'expected',since:stamp,role:'starter'}]},{home:false,team:'Away',team_abbr:'AWY',players:[]}]};
 return {version:1,date:day,generated_at:stamp,odds:{fetched_at:stamp,rows:["draftkings","fanduel","betmgm"].flatMap((bookmaker,i)=>[{...quote,bookmaker,quote_id:"q"+i+"o"},{...quote,bookmaker,quote_id:"q"+i+"u",side:"under"}])},lineups:{fetched_at:stamp,payload:{sport:'basketball_nba',count:1,games:[game]}},injuries:{fetched_at:stamp,payload:{sport:'basketball_nba',count:0,players:[]}},crosswalk:{'nba:7':'7'},history:Array.from({length:20},(_,i)=>({player_id:'7',team:'HOM',opponent:'OTH',date:new Date(Date.UTC(2026,10,i+1)).toISOString().slice(0,10),game_id:String(i),minutes:30,metrics:{pts:25}}))};
}
function provider(stamp){return {version:1,source:'PropLine API',observedAt:stamp,events:[{eventId:'1',status:'final',startsAt,homeTeam:'Home',awayTeam:'Away',homeTricode:'HOM',awayTricode:'AWY',sourceSha256:'a'.repeat(64),players:[{playerId:'nba:7',team:'HOM',minutes:30,metrics:{points:21}}]}]};}
test('whole daily workflow uses frozen morning capture, immutable pregame evidence and final settlement',async()=>{
 const temp=await mkdtemp(join(tmpdir(),'daily-workflow-')),root=join(temp,'archive'),stateRoot=join(temp,'state');
 let now='2026-12-08T12:05:00Z',calls=[];
 const options={root,stateRoot,clock:()=>new Date(now),collect:async(kind,req)=>{calls.push(kind);return kind==='sources'?source(now):provider(now);}};
 try{
  assert.equal((await tick(options)).results[0].status,'ok');
  assert.equal((await tick(options)).results.length,0);
  now='2026-12-08T12:30:00Z';assert.equal((await tick(options)).results[0].status,'ok');
  const original=await morningCapture(root,day);assert.equal(original.run.eligibleCount,2);assert.equal(original.snapshot.linePolicy,"reference-main-line-v1");assert.ok(original.snapshot.candidates.every(c=>c.evidence.mainLine.bookCount===3));
  await capture(revisedRoot(root),day,original.snapshot,original.run);
  now='2026-12-08T23:15:00Z';assert.equal((await tick(options)).results[0].status,'ok');
  assert.equal((await readdir(join(root,day,'pregame-evidence'))).length,1);
  assert.deepEqual((await morningCapture(root,day)).run,original.run);
  assert.equal((await tick(options)).results.length,0);
  now='2026-12-09T04:00:00Z';const r=await tick(options);assert.equal(r.results[0].result.state,'final');
  assert.equal((await morningReport(root)).profiles.find(x=>x.profile==='conservative').ticketHitRate,1);
  assert.equal((await morningReport(revisedRoot(root))).profiles.find(x=>x.profile==='conservative').ticketHitRate,1);
  assert.deepEqual(calls,['sources','sources','results']);
  assert.equal((await tick(options)).results.length,0);
 }finally{await rm(temp,{recursive:true,force:true});}
});
test('late freeze never backfills and failed collection is bounded',async()=>{
 const temp=await mkdtemp(join(tmpdir(),'daily-late-'));let now='2026-12-08T12:05:00Z',calls=0;
 try{
 const opts={root:join(temp,'archive'),stateRoot:join(temp,'state'),clock:()=>new Date(now),collect:async()=>{calls++;throw Error('provider unavailable');}};
 assert.equal((await tick(opts)).results[0].status,'failed');assert.equal((await tick(opts)).results.length,0);
 now='2026-12-08T12:31:00Z';assert.equal((await tick(opts)).results.length,0);assert.equal(calls,1);assert.equal((await morningReport(opts.root)).days,0);
 await mkdir(join(opts.stateRoot,'tick.lock'));assert.equal((await tick(opts)).state,'locked');
 }finally{await rm(temp,{recursive:true,force:true});}
});

test('late recovery settles in separate archive with distinct receipts and no morning backfill',async()=>{
 const temp=await mkdtemp(join(tmpdir(),'daily-recovery-')),root=join(temp,'archive'),stateRoot=join(temp,'state');
 const recovery=join(root,'recovery'),stamp='2026-12-08T18:00:00Z',now='2026-12-09T04:00:00Z';
 let calls=0;
 try{
  const snapshot=buildFreshSnapshot(source(stamp),stamp,{cohort:'morning-v1',strategyVersion:'morning-strategies-v2',linePolicy:'reference-main-line-v1'});
  snapshot.recovery={kind:'late-paper-run',excludedFromMorningCohortResults:true,asOf:stamp};
  const run=simulate(snapshot);
  assert.equal(run.tickets.find(t=>t.profile==='conservative').state,'virtual-ticket');
  await capture(recovery,day,snapshot,run);
  const opts={root,stateRoot,clock:()=>new Date(now),collect:async(kind)=>{assert.equal(kind,'results');calls++;return provider(now);}};
  const r=await tick(opts);
  assert.equal(r.results.length,1);assert.equal(r.results[0].action,'settle-recovery-'+day+'-night');assert.equal(r.results[0].result.state,'final');
  assert.equal((await morningReport(root)).days,0);
  assert.equal((await morningReport(recovery)).profiles.find(x=>x.profile==='conservative').ticketHitRate,1);
  assert.equal((await readSettlements(recovery,day)).length,1);
  assert.equal((await tick(opts)).results.length,0);assert.equal(calls,1);
 }finally{await rm(temp,{recursive:true,force:true});}
});
