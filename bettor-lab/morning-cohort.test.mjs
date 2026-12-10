import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate} from './engine.mjs';
const asOf='2026-12-08T12:30:00Z';
function fixture(patch={}){
 return {league:'NBA',eventId:'event1',playerId:'nba:7',metric:'points',side:'over',line:10.5,odds:1.9,book:'fixture',quoteId:'q1',evidenceId:'e1',startsAt:'2026-12-09T00:00:00Z',quotedAt:'2026-12-08T12:25:00Z',evidenceAt:'2026-12-08T12:25:00Z',historyThrough:'2026-12-08T00:00:00Z',identityVerified:true,availability:'provisional',seasonN:20,seasonHits:18,recentN:10,recentHits:9,minutesStability:.9,matchupScore:null,evidence:{expectedLineup:true,injuryConflict:false},...patch};
}
const snap=(c,cohort)=>({asOf,sourceId:'synthetic-morning',candidates:[c],...(cohort?{cohort}:{})});
test('morning provisional evidence is separate from strict confirmed evidence',()=>{
 const c=fixture();assert.equal(simulate(snap(c)).eligibleCount,0);
 const r=simulate(snap(c,'morning-v1'));assert.equal(r.cohort,'morning-v1');assert.equal(r.eligibleCount,1);
 assert.equal(r.tickets.find(t=>t.profile==='conservative').state,'virtual-ticket');
 assert.equal(r.tickets.find(t=>t.profile==='conservative').legs[0].availability,'provisional');
 assert.equal(r.tickets.find(t=>t.profile==='matchup').state,'no-bet');
 assert.equal(r.tickets.find(t=>t.profile==='value').state,'no-bet');
});
test('morning never overrides unknown lineup, injury conflict, missing workload or stale prices',()=>{
 for(const c of [fixture({evidence:{expectedLineup:false,injuryConflict:false}}),fixture({evidence:{expectedLineup:true,injuryConflict:true}}),fixture({minutesStability:null}),fixture({quotedAt:'2026-12-08T10:00:00Z'})])assert.equal(simulate(snap(c,'morning-v1')).eligibleCount,0);
});
test('strict replay remains unchanged; unknown cohort is rejected',()=>{
 const c=fixture({availability:'available',matchupScore:.8});
 const r=simulate(snap(c));assert.equal(r.cohort,undefined);assert.equal(r.eligibleCount,1);assert.deepEqual(r,simulate(snap(c)));
 assert.throws(()=>simulate(snap(c,'unknown')),/unsupported cohort/);
});
