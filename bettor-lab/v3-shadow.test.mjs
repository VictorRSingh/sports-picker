import test from 'node:test';
import assert from 'node:assert/strict';
import {estimate,freezeShadow,evaluateShadow,digest} from './v3-shadow.mjs';
const now='2026-12-10T21:00:00Z',stamp='2026-12-10T20:55:00Z',start='2026-12-11T00:00:00Z';
function fixture(){
 const quote={sport:'basketball_nba',event_id:'1',player_id:'nba:7',quote_id:'q1',metric:'pts',side:'over',line:'20.5',american_price:-110,bookmaker:'draftkings',home_team:'Home',away_team:'Away',commence_time:start,live:false,fetched_at:stamp,source_updated_at:stamp};
 const game={event_id:1,game_date:'2026-12-10',source_game_id:'0022600001',teams:[{home:true,team:'Home',team_abbr:'HOM',status:'expected',updated_at:stamp,players:[{player_id:'nba:7',status:'expected',since:stamp,role:'starter'}]},{home:false,team:'Away',team_abbr:'AWY',players:[]}]};
 const report={player_id:'nba:8',team_abbr:'HOM',official_status:'Out',status_code:'out',official_game_at:start,official_report_at:stamp};
 return {version:1,date:'2026-12-10',generated_at:stamp,odds:{fetched_at:stamp,rows:[quote,{...quote,side:'under',quote_id:'q2'}]},lineups:{fetched_at:stamp,payload:{sport:'basketball_nba',count:1,games:[game]}},injuries:{fetched_at:stamp,payload:{sport:'basketball_nba',count:1,players:[report]}},crosswalk:{'nba:7':'7'},history:Array.from({length:20},(_,i)=>({player_id:'7',team:'HOM',opponent:'AWY',date:new Date(Date.UTC(2026,10,i+1)).toISOString().slice(0,10),game_id:String(i),minutes:i<10?20:40,metrics:{pts:i<10?10:20}}))};
}
function final(){return {version:1,source:'PropLine API',observedAt:'2026-12-11T03:00:00Z',events:[{eventId:'1',status:'final',startsAt:start,homeTeam:'Home',awayTeam:'Away',sourceSha256:'a'.repeat(64),players:[{playerId:'nba:7',team:'HOM',minutes:40,metrics:{points:20}}]}]};}
test('freeze exact identity once per metric without odds or tickets',()=>{
 const f=fixture(),a=freezeShadow(f,now);assert.equal(a.rows.length,1);const r=a.rows[0];assert.equal(r.baseline,15);assert.equal(r.estimate,17.5);assert.equal(r.injuries.ownStatus,'unknown');assert.equal(r.injuries.teammates[0].status,'out');assert.equal(r.lineup.status,'expected');assert.equal(r.line,undefined);assert.equal(a.sourceDigest,digest(f));assert.equal(a.tickets,undefined);
});
test('stale capture, stale lineup and post-tip freeze fail closed',()=>{
 const f=fixture();assert.throws(()=>freezeShadow(f,'2026-12-10T23:59:00Z'),/stale/);f.lineups.payload.games[0].teams[0].players[0].since='2026-12-09T20:59:00Z';assert.equal(freezeShadow(f,now).rows.length,0);
});
test('own injury conflicts and late scheduled starts excluded',()=>{
 const f=fixture();f.injuries.payload.players[0].player_id='nba:7';assert.equal(freezeShadow(f,now).rows.length,0);
 const g=fixture();g.odds.rows.forEach(q=>q.commence_time='2026-12-10T21:10:00Z');assert.equal(freezeShadow(g,now).rows.length,0);
});
test('missing workload falls back and future history rejected',()=>{
 const f=fixture();f.history[0].minutes=null;const r=estimate(f.history,'pts',f.date);assert.equal(r.active,false);assert.equal(r.estimate,r.baseline);f.history[0].date=f.date;assert.throws(()=>estimate(f.history,'pts',f.date),/future/);
});
test('paired evaluation and injury stratification',()=>{
 const a=freezeShadow(fixture(),now),r=evaluateShadow(a,final());assert.equal(r.scores.points.n,1);assert.equal(r.scores.points.baselineMAE,5);assert.equal(r.scores.points.variantMAE,2.5);assert.equal(r.scores['points:reported-teammate-out'].n,1);
});
test('nonfinal, wrong team and missing participation remain unresolved',()=>{
 const a=freezeShadow(fixture(),now),r=final();r.events[0].status='live';assert.equal(evaluateShadow(a,r).unresolved['final metadata mismatch'],1);r.events[0].status='final';r.events[0].players[0].team='AWY';assert.equal(evaluateShadow(a,r).unresolved['unverified participation or metric'],1);r.events[0].players[0].team='HOM';r.events[0].players[0].minutes=0;assert.equal(evaluateShadow(a,r).unresolved['unverified participation or metric'],1);
});

test('older lineup status remains provisional and does not change estimates',()=>{
 const f=fixture(),base=freezeShadow(f,now).rows[0];
 const team=f.lineups.payload.games[0].teams[0];team.status='confirmed';team.players[0].status='confirmed';team.players[0].since='2026-12-10T19:00:00Z';
 const archive=freezeShadow(f,now),r=archive.rows[0];
 assert.equal(r.lineup.recency,'older-status-provisional');assert.equal(r.lineup.evidenceClass,'provisional');
 assert.equal(r.lineup.playerAgeMs,7200000);assert.equal(r.estimate,base.estimate);assert.equal(r.baseline,base.baseline);
 assert.equal(evaluateShadow(archive,final()).scores['points:lineup:older-status-provisional'].n,1);
});
test('fresh retrieval does not excuse future status or stale team status',()=>{
 const f=fixture();f.lineups.payload.games[0].teams[0].updated_at='2026-12-09T20:00:00Z';assert.equal(freezeShadow(f,now).rows.length,0);
 const g=fixture();g.lineups.payload.games[0].teams[0].players[0].since='2026-12-10T20:56:00Z';assert.equal(freezeShadow(g,now).rows.length,0);
});
