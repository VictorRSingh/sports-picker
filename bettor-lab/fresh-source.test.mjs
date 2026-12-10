import test from 'node:test';
import assert from 'node:assert/strict';
import {buildFreshSnapshot} from './fresh-source.mjs';
import {simulate} from './engine.mjs';
const asOf='2026-12-08T12:30:00Z',stamp='2026-12-08T12:25:00Z',start='2026-12-09T00:00:00Z';
function fixture(){
 const quote={sport:'basketball_nba',event_id:'1',player_id:'nba:7',quote_id:'q1',metric:'pts',side:'over',line:'20.5',american_price:-110,bookmaker:'draftkings',home_team:'Home',away_team:'Away',commence_time:start,live:false,fetched_at:stamp,source_updated_at:stamp};
 const game={event_id:1,game_date:'2026-12-08',source_game_id:'0022600001',teams:[{home:true,team:'Home',team_abbr:'HOM',status:'confirmed',updated_at:stamp,players:[{player_id:'nba:7',status:'confirmed',since:stamp,role:'starter'}]},{home:false,team:'Away',team_abbr:'AWY',players:[]}]};
 const report={player_id:'nba:7',team_abbr:'HOM',official_status:'Available',status_code:'available',official_game_at:start,official_report_at:stamp};
 return {version:1,date:'2026-12-08',generated_at:stamp,odds:{fetched_at:stamp,rows:[quote]},lineups:{fetched_at:stamp,payload:{sport:'basketball_nba',count:1,games:[game]}},injuries:{fetched_at:stamp,payload:{sport:'basketball_nba',count:1,players:[report]}},crosswalk:{'nba:7':'7'},history:Array.from({length:20},(_,i)=>({player_id:'7',team:'HOM',opponent:i<5?'AWY':'OTH',date:new Date(Date.UTC(2026,10,i+1)).toISOString().slice(0,10),game_id:String(i),minutes:30,metrics:{pts:25}}))};
}
test('fresh exact identities and explicit availability qualify, fixed book precedence',()=>{
 const f=fixture();f.odds.rows.push({...f.odds.rows[0],bookmaker:'fanduel',quote_id:'q2',american_price:120});
 const s=buildFreshSnapshot(f,asOf);assert.equal(s.candidates.length,1);assert.equal(s.candidates[0].book,'draftkings');assert.equal(s.candidates[0].seasonHits,20);assert.equal(s.candidates[0].recentHits,10);assert.equal(s.candidates[0].matchupScore,1);assert.equal(s.candidates[0].nbaGameId,'0022600001');assert.equal(simulate(s).eligibleCount,1);
});
test('expected lineup and absent injury report do not establish availability',()=>{
 const f=fixture();f.lineups.payload.games[0].teams[0].players[0].status='expected';assert.equal(simulate(buildFreshSnapshot(f,asOf)).eligibleCount,0);
 const g=fixture();g.injuries.payload.players=[];g.injuries.payload.count=0;assert.equal(buildFreshSnapshot(g,asOf).candidates[0].availability,'unavailable');
});
test('reject old quote and conflicting event/player identity',()=>{
 const f=fixture();f.odds.rows[0].source_updated_at='2026-12-08T10:00:00Z';assert.equal(buildFreshSnapshot(f,asOf).candidates.length,0);
 const g=fixture();g.odds.rows[0].home_team='wrong';assert.equal(buildFreshSnapshot(g,asOf).candidates.length,0);
 const h=fixture();h.crosswalk['nba:7']='8';assert.equal(buildFreshSnapshot(h,asOf).candidates.length,0);
});
test('future history, sparse opponent history and stale source cannot qualify',()=>{
 const f=fixture();f.history[0].date=f.date;assert.equal(buildFreshSnapshot(f,asOf).candidates.length,0);
 const g=fixture();g.history.forEach((r,i)=>r.opponent=i===0?'AWY':'OTH');assert.equal(buildFreshSnapshot(g,asOf).candidates[0].matchupScore,null);assert.equal(simulate(buildFreshSnapshot(g,asOf)).eligibleCount,0);
 const h=fixture();h.generated_at='2026-12-08T10:00:00Z';assert.throws(()=>buildFreshSnapshot(h,asOf),/stale/);
});

test('v2 role proxy, previous-season matchup and market consensus remain distinct from calibration',()=>{
 const f=fixture();const q=f.odds.rows[0];f.history.forEach((r,i)=>{r.opponent=i===0?'AWY':'OTH';r.minutes=22});
 f.history.push({...f.history[0],date:'2025-11-01',game_id:'prior1',priorSeason:true},{...f.history[0],date:'2026-01-01',game_id:'prior2',priorSeason:true});
 f.odds.rows.push({...q,bookmaker:'fanduel',quote_id:'f-over',american_price:-150},{...q,bookmaker:'fanduel',quote_id:'f-under',side:'under',american_price:130},{...q,bookmaker:'betmgm',quote_id:'b-over',american_price:-150},{...q,bookmaker:'betmgm',quote_id:'b-under',side:'under',american_price:130});
 const snap=buildFreshSnapshot(f,asOf,{cohort:'morning-v1',strategyVersion:'morning-strategies-v2'});
 const c=snap.candidates.find(c=>c.book==='draftkings'&&c.side==='over');
 assert.equal(c.seasonN,20);assert.equal(c.evidence.opponentHistory.n,3);assert.equal(c.evidence.opponentHistory.priorN,2);assert.equal(c.evidence.roleProxy,'limited-minutes');
 assert.equal(c.evidence.referenceBookCount,2);assert.equal(c.calibrationAccepted,undefined);
 assert.equal(simulate(snap).tickets.find(t=>t.profile==='value').state,'virtual-ticket');
 const legacy=simulate({...snap,strategyVersion:undefined});assert.equal(legacy.tickets.find(t=>t.profile==='value').state,'no-bet');
});
test('v2 high risk adapts to two distinct events, never one',()=>{
 const snap=buildFreshSnapshot(fixture(),asOf,{cohort:'morning-v1',strategyVersion:'morning-strategies-v2'});
 assert.equal(simulate(snap).tickets.find(t=>t.profile==='high-risk').state,'no-bet');
 snap.candidates.push({...snap.candidates[0],eventId:'2',quoteId:'q2',evidenceId:'e2'});
 const ticket=simulate(snap).tickets.find(t=>t.profile==='high-risk');assert.equal(ticket.state,'virtual-ticket');assert.equal(ticket.legs.length,2);
 assert.equal(simulate({...snap,strategyVersion:undefined}).tickets.find(t=>t.profile==='high-risk').state,'no-bet');
});
