import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {freezeMorning,morningCapture,settleMorning,morningReport} from './morning-run.mjs';
const stamp='2026-12-08T12:15:00Z',now='2026-12-08T12:30:00Z',startsAt='2026-12-09T00:00:00Z',day='2026-12-08',observedAt='2026-12-09T04:00:00Z';
function source(){
 const quote={sport:'basketball_nba',event_id:'1',player_id:'nba:7',quote_id:'q1',metric:'pts',side:'over',line:'20.5',american_price:-110,bookmaker:'draftkings',home_team:'Home',away_team:'Away',commence_time:startsAt,live:false,fetched_at:stamp,source_updated_at:stamp};
 const game={event_id:1,game_date:day,source_game_id:'0022600001',teams:[{home:true,team:'Home',team_abbr:'HOM',status:'expected',updated_at:stamp,players:[{player_id:'nba:7',status:'expected',since:stamp,role:'starter'}]},{home:false,team:'Away',team_abbr:'AWY',players:[]}]};
 return {version:1,date:day,generated_at:stamp,odds:{fetched_at:stamp,rows:[quote]},lineups:{fetched_at:stamp,payload:{sport:'basketball_nba',count:1,games:[game]}},injuries:{fetched_at:stamp,payload:{sport:'basketball_nba',count:0,players:[]}},crosswalk:{'nba:7':'7'},history:Array.from({length:20},(_,i)=>({player_id:'7',team:'HOM',opponent:'OTH',date:new Date(Date.UTC(2026,10,i+1)).toISOString().slice(0,10),game_id:String(i),minutes:30,metrics:{pts:25}}))};
}
const provider=()=>({version:1,source:'PropLine API',observedAt,events:[{eventId:'1',status:'final',startsAt,homeTeam:'Home',awayTeam:'Away',homeTricode:'HOM',awayTricode:'AWY',sourceSha256:'a'.repeat(64),players:[{playerId:'nba:7',team:'HOM',minutes:30,metrics:{points:21}}]}]});
test('morning capture locks, result pipeline resolves, and report reflects only virtual history',async()=>{
 const root=await mkdtemp(join(tmpdir(),'morning-test-'));
 try{
  await assert.rejects(freezeMorning(root,source(),'2026-12-08T12:31:00Z'),/07:30/);
  const c=await freezeMorning(root,source(),now);
  assert.equal(c.run.cohort,'morning-v1');assert.equal(c.run.eligibleCount,1);
  await assert.rejects(freezeMorning(root,source(),now));
  const pending=await settleMorning(root,day,{...provider(),events:[]},observedAt);
  assert.equal(pending.state,'pending');
  const result=await settleMorning(root,day,provider(),observedAt);
  assert.equal(result.state,'final');
  assert.equal(result.report.tickets.find(t=>t.profile==='conservative').result,'win');
  assert.equal((await settleMorning(root,day,provider(),observedAt)).state,'already-final');
  assert.equal((await morningReport(root)).days,1);
  assert.deepEqual((await morningCapture(root,day)).run,c.run);
 }finally{await rm(root,{recursive:true,force:true});}
});
