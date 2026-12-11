import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSnapshot} from './data-adapter.mjs';
import {simulate} from './engine.mjs';
import {createHash} from 'node:crypto';

const hash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const asOf = '2026-12-08T12:15:00Z';
function fixture() {
  const research = {version:1, generated_at:'2026-12-08T12:00:00Z', events:[{league:'NBA',event_id:'evt-1',game_date:'2026-12-08',season:2027,history_as_of_exclusive:'2026-12-08',players:[{provider_player_id:'nba:7',historical_player_id:'hist7',performance:{points:{season:{n:20}}}}]}]};
  const odds = {version:1, feeds:[{sport:'basketball_nba',fetched_at:'2026-12-08T12:05:00Z',rows:[{event_id:'evt-1',player_id:'nba:7',metric:'pts',side:'over',line:'20.5',american_price:-110,bookmaker:'fixture-book',quote_id:'quote-1',commence_time:'2026-12-08T23:00:00Z',source_updated_at:'2026-12-08T12:04:00Z'}]}]};
  const context = {version:1, generated_at:'2026-12-08T12:06:00Z', events:[{league:'NBA',event_id:'evt-1',players:[{provider_player_id:'nba:7',historical_player_id:'hist7',history_as_of_exclusive:'2026-12-08',performance:{points:{season:{n:20}}},recent_observations:Array.from({length:12},(_,i)=>({date:`2026-12-${String(7-i).padStart(2,'0')}`,metrics:{points:i%2?21:20}}))}]}]};
  context.odds_sha256 = hash(odds); context.research_sha256 = hash(research);
  return {research,odds,context};
}

test('exact event/player/metric joins preserve quote and observed recent counts',()=>{
  const snap=buildSnapshot({...fixture(),asOf,sourceId:'synthetic'});
  assert.equal(snap.candidates.length,1); assert.equal(snap.diagnostics.joins,1);
  const c=snap.candidates[0];
  assert.equal(c.quoteId,'quote-1'); assert.equal(c.playerId,'nba:7');
  assert.equal(c.odds,1+100/110); assert.equal(c.recentN,12); assert.equal(c.recentHits,6);
  assert.equal(c.seasonHits,null); assert.equal(c.availability,'unavailable');
  assert.equal(c.minutesStability,null); assert.equal(c.matchupScore,null);
  const run=simulate(snap); assert.equal(run.eligibleCount,0); assert.equal(run.excluded[0].reason,'identity or availability unresolved');
});

test('context hash mismatch, event mismatch, and missing player identity fail closed',()=>{
  const f=fixture(); f.context.odds_sha256='0'.repeat(64);
  assert.equal(buildSnapshot({...f,asOf,sourceId:'synthetic'}).candidates.length,0);
  const g=fixture(); g.odds.feeds[0].rows[0].event_id='other';
  g.context.odds_sha256=hash(g.odds);
  const wrong=buildSnapshot({...g,asOf,sourceId:'synthetic'});
  assert.equal(wrong.candidates.length,0); assert.ok(wrong.diagnostics.rejected.some(x=>x.code==='event_mismatch'));
  const h=fixture(); delete h.odds.feeds[0].rows[0].player_id; h.context.odds_sha256=hash(h.odds);
  const missing=buildSnapshot({...h,asOf,sourceId:'synthetic'});
  assert.equal(missing.candidates.length,0); assert.ok(missing.diagnostics.rejected.some(x=>x.code==='missing_player_identity'));
});

test('stale, future, or absent projection timestamps are unavailable',()=>{
  const f=fixture(); f.odds.feeds[0].fetched_at='2026-12-09T00:00:00Z';
  assert.equal(buildSnapshot({...f,asOf,sourceId:'synthetic'}).candidates.length,0);
  const g=fixture(); delete g.context.generated_at;
  assert.equal(buildSnapshot({...g,asOf,sourceId:'synthetic'}).candidates.length,0);
  const h=fixture(); h.research.generated_at='2026-12-01T00:00:00Z';
  h.context.research_sha256=hash(h.research);
  assert.equal(buildSnapshot({...h,asOf,sourceId:'synthetic'}).candidates.length,0);
});
