import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {makeHistoryReader} from './history-evidence.mjs';
const asOf='2026-12-08T12:00:00Z';
function fixture(){
 const roster={provider_player_id:'nba:7',historical_player_id:'7',team:'AAA'};
 const event={event_id:'1',game_date:'2026-12-08',teams:['AAA','BBB'],players:[roster]};
 const research={version:1,events:[event]};
 const rows=Array.from({length:20},(_,i)=>({game_id:String(i),date:new Date(Date.UTC(2026,10,10+i)).toISOString().slice(0,10),opponent:i%2?'BBB':'CCC',minutes:30,metrics:{pts:i<10?10:30}}));
 const history={version:1,generated_at:'2026-12-08T11:59:00Z',history_as_of_exclusive:'2026-12-08',research_sha256:createHash('sha256').update(JSON.stringify(research)).digest('hex'),events:[{event_id:'1',date:'2026-12-08',teams:['AAA','BBB'],players:[{player_id:'nba:7',historical_player_id:'7',team:'AAA',rows}]}]};
 return {research,history,event,roster,asOf};
}
test('history counts exact full-season and last ten; opponent and workload descriptive',()=>{
 const f=fixture(), reader=makeHistoryReader(f), x=reader.get(f.event,f.roster,'pts',20.5,'over');
 assert.equal(reader.state,'available');
 assert.equal(x.seasonN,20);assert.equal(x.seasonHits,10);assert.equal(x.recentN,10);assert.equal(x.recentHits,10);assert.equal(x.minutesStability,1);
 assert.deepEqual(x.opponentHistory,{opponent:'BBB',n:10,hits:5});
 assert.equal(reader.get(f.event,f.roster,'pts',20.5,'under').seasonHits,10);
});
test('missing metric or minutes is not replaced or backfilled',()=>{
 const f=fixture();delete f.history.events[0].players[0].rows[19].metrics.pts;f.history.events[0].players[0].rows[18].minutes=null;
 const x=makeHistoryReader(f).get(f.event,f.roster,'pts',20.5,'over');
 assert.equal(x.seasonN,19);assert.equal(x.recentN,9);assert.equal(x.minutesStability,null);
});
test('history refuses future rows, duplicate rows, mismatch, and future capture',()=>{
 for(const change of [
 f=>{f.history.events[0].players[0].rows[0].date='2026-12-08'},
 f=>{f.history.events[0].players[0].rows[1].game_id='0'},
 f=>{f.history.research_sha256='bad'},
 f=>{f.history.generated_at='2026-12-09T12:00:00Z'}
 ]){const f=fixture();change(f);assert.equal(makeHistoryReader(f).state,'invalid');}
 const f=fixture();assert.equal(makeHistoryReader(f).get(f.event,{...f.roster,team:'BBB'},'pts',20.5,'over'),null);
});
