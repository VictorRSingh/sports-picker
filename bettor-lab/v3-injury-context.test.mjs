import test from 'node:test';
import assert from 'node:assert/strict';
import {buildInjuryContext} from './v3-injury-context.mjs';
const asOf='2026-12-10T18:37:00Z',stamp='2026-12-10T18:20:00Z',start='2026-12-11T03:00:00Z';
function fixture(){
 const report=(player_id,team_abbr,official_status)=>({player_id,team_abbr,official_status,official_game_at:start,official_report_at:stamp});
 const players=[report('nba:8','LAL','Out'),report('nba:9','UTA','Questionable'),report('nba:10','UTA','Out')];
 const source={date:'2026-12-10',generated_at:stamp,lineups:{fetched_at:stamp,payload:{sport:'basketball_nba',count:1,games:[{event_id:'1',game_date:'2026-12-10',teams:[{team_abbr:'LAL',players:[{player_id:'nba:7'}]},{team_abbr:'UTA',players:[]}]}]}},injuries:{fetched_at:stamp,payload:{sport:'basketball_nba',count:players.length,players}}};
 const snapshot={asOf,sourceId:'fixture',candidates:[{eventId:'1',playerId:'nba:7',teamTricode:'LAL',startsAt:start},{eventId:'1',playerId:'nba:7',teamTricode:'LAL',startsAt:start,metric:'assists'}]};
 return {source,snapshot};
}
test('off-lineup teammate out and opponent reports retained, missing own report unknown',()=>{
 const {source,snapshot}=fixture(),before=JSON.stringify({source,snapshot});
 const result=buildInjuryContext(source,snapshot),c=result.contexts[0];
 assert.equal(result.contexts.length,1);
 assert.equal(c.ownStatus,'unknown');
 assert.equal(c.teammates[0].status,'out');
 assert.equal(result.diagnostics.withReportedTeammateOut,1);
 assert.equal(result.diagnostics.withReportedOpponentOut,1);
 assert.equal(result.diagnostics.withUncertainOpponent,1);
 assert.equal(c.adjustmentApplied,false);
 assert.equal(c.historicalAbsenceVerified,false);
 assert.equal(JSON.stringify({source,snapshot}),before);
});
test('stale feed fails closed and no player status is invented',()=>{
 const {source,snapshot}=fixture();source.injuries.fetched_at='2026-12-10T16:00:00Z';
 const r=buildInjuryContext(source,snapshot);
 assert.equal(r.contexts[0].state,'unknown');
 assert.deepEqual(r.contexts[0].teammates,[]);
});
test('conflicting, future, stale and other-game reports do not establish absence',()=>{
 const {source,snapshot}=fixture(),p=source.injuries.payload;
 p.players.push({...p.players[0],official_status:'Available'}, {...p.players[1],player_id:'nba:11',official_report_at:'2026-12-10T20:00:00Z'},{...p.players[2],player_id:'nba:12',official_game_at:'2026-12-11T04:00:00Z'});
 p.count=p.players.length;
 const r=buildInjuryContext(source,snapshot);
 assert.equal(r.contexts[0].teammates[0].status,'unknown');
 assert.equal(r.diagnostics.withReportedTeammateOut,0);
 assert.equal(r.contexts[0].opponents.find(x=>x.playerId==='nba:11').status,'unknown');
 assert.equal(r.contexts[0].opponents.some(x=>x.playerId==='nba:12'),false);
});
test('missing or mismatched roster identity is unknown',()=>{
 const {source,snapshot}=fixture();snapshot.candidates[0].teamTricode='BOS';snapshot.candidates.pop();
 assert.equal(buildInjuryContext(source,snapshot).contexts[0].state,'unknown');
});
