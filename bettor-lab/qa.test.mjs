import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate,settle,summarize} from './engine.mjs';

const asOf='2026-12-08T12:15:00Z';
const candidate=(i,patch={})=>({league:'NBA',eventId:'event'+i,playerId:'player'+i,metric:'points',side:'over',line:10.5,odds:1.8,book:'fixture',quoteId:'quote'+i,evidenceId:'evidence'+i,startsAt:'2026-12-09T00:00:00Z',quotedAt:'2026-12-08T12:00:00Z',evidenceAt:'2026-12-08T12:00:00Z',historyThrough:'2026-12-08T04:00:00Z',identityVerified:true,availability:'available',seasonN:20,seasonHits:16,recentN:10,recentHits:8,minutesStability:.9,matchupScore:.8,role:'role-player',...patch});
const snapshot=(candidates=[0,1,2,3,4].map(candidate))=>({asOf,sourceId:'offline-qa',candidates});
const observation=(i,patch={})=>({league:'NBA',eventId:'event'+i,playerId:'player'+i,metric:'points',value:15,final:true,identityVerified:true,participation:'observed',sourceId:'fixture',observedAt:'2026-12-09T03:00:00Z',...patch});

test('QA: history cutoff later than evidence timestamp is excluded',()=>{
 const c=candidate(0,{historyThrough:'2026-12-09T01:00:00Z'});
 const run=simulate(snapshot([c]));
 assert.equal(run.eligibleCount,0);
});

test('QA: settlement rejects mismatched event league',()=>{
 const run=simulate(snapshot());
 const bad=observation(0,{league:'WNBA'});
 const settled=settle(run,[bad]);
 assert.equal(settled.tickets.find(t=>t.profile==='conservative').result,'unresolved');
});

test('QA: malformed non-ISO timestamps are rejected',()=>{
 const c=candidate(0,{quotedAt:'December 8, 2026 12:00 UTC'});
 assert.equal(simulate(snapshot([c])).eligibleCount,0);
});

test('QA: absent and malformed observations remain unresolved; duplicate identities reject',()=>{
 const run=simulate(snapshot());
 assert.equal(settle(run,[]).tickets.find(t=>t.profile==='conservative').result,'unresolved');
 assert.equal(settle(run,[{...observation(0),value:'15'}]).tickets.find(t=>t.profile==='conservative').result,'unresolved');
 assert.throws(()=>settle(run,[observation(0),observation(0)]),/duplicate observation/);
});

test('QA: duplicate eligible markets reject; duplicate events do not create independent legs',()=>{
 assert.throws(()=>simulate(snapshot([candidate(0),candidate(0)])),/duplicate market/);
 const run=simulate(snapshot([candidate(0),candidate(1,{eventId:'event0'})]));
 assert.equal(run.tickets.find(t=>t.profile==='balanced').state,'no-bet');
});

test('QA: empty samples report zero counts and null rates/ROI',()=>{
 for(const row of summarize([])){
  assert.equal(row.tickets,0);assert.equal(row.noBets,0);assert.equal(row.unresolved,0);
  assert.equal(row.legHitRate,null);assert.equal(row.ticketHitRate,null);assert.equal(row.roi,null);
 }
});

test('QA: deterministic replay and digest input change with candidate ordering',()=>{
 const a=snapshot(), b=snapshot([...a.candidates].reverse());
 assert.deepEqual(simulate(a),simulate(a));
 assert.notEqual(simulate(a).inputDigest,simulate(b).inputDigest);
});
