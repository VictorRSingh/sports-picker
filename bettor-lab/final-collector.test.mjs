import test from 'node:test';
import assert from 'node:assert/strict';
import {collectFinalFeeds} from './final-collector.mjs';
const id='0022600001',start='2026-12-08T00:00:00Z';
const leg={league:'NBA',nbaGameId:id,startsAt:start};
const run={mode:'simulation-only',tickets:[{legs:[leg]},{legs:[leg]}]};
const response=game=>new Response(JSON.stringify({game}));
test('deduplicates final games and retains hashes for both feeds',async()=>{
 const urls=[];
 const r=await collectFinalFeeds(run,{asOf:'2026-12-08T04:00:00Z',fetcher:async url=>{urls.push(url);return response({gameId:id,gameStatus:3});}});
 assert.equal(urls.length,2);assert.equal(r.boxscores.length,1);assert.equal(r.playByPlay.length,1);assert.equal(r.diagnostics[0].boxSha256.length,64);
});
test('early games and nonfinal responses remain pending',async()=>{
 let calls=0;const fetcher=async()=>{calls++;return response({gameId:id,gameStatus:2});};
 const r=await collectFinalFeeds(run,{asOf:'2026-12-08T01:00:00Z',fetcher});assert.equal(r.diagnostics[0].state,'not-due');assert.equal(calls,0);
 const s=await collectFinalFeeds(run,{asOf:'2026-12-08T04:00:00Z',fetcher});assert.equal(s.diagnostics[0].state,'not-final');assert.equal(calls,1);
});
test('identity mismatch and HTTP failure remain unresolved',async()=>{
 for(const fetcher of [async()=>response({gameId:'0022600002',gameStatus:3}),async()=>new Response('',{status:403})]){
  const r=await collectFinalFeeds(run,{asOf:'2026-12-08T04:00:00Z',fetcher});assert.equal(r.diagnostics[0].state,'unresolved');assert.equal(r.boxscores.length,0);
 }
 await assert.rejects(collectFinalFeeds({mode:'simulation-only',tickets:[{legs:[{...leg,nbaGameId:'../../etc'}]}]},{asOf:'2026-12-08T04:00:00Z'}),/identity/);
});
