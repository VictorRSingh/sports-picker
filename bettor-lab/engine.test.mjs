import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate,settle,summarize,profiles} from './engine.mjs';
const asOf='2026-12-08T12:15:00Z';
const candidate=(i,patch={})=>({league:'NBA',eventId:'event'+i,playerId:'player'+i,metric:'points',side:i%2?'under':'over',line:10.5,odds:1.8,book:'fixture',quoteId:'quote'+i,evidenceId:'evidence'+i,startsAt:'2026-12-09T00:00:00Z',quotedAt:'2026-12-08T12:00:00Z',evidenceAt:'2026-12-08T12:00:00Z',historyThrough:'2026-12-08T04:00:00Z',identityVerified:true,availability:'available',seasonN:20,seasonHits:16,recentN:10,recentHits:8,minutesStability:.9,matchupScore:.8,role:'role-player',...patch});
const snap=(candidates=Array.from({length:5},(_,i)=>candidate(i)))=>({asOf,sourceId:'synthetic-test',candidates});
test('eight profiles deterministic, independent events, no unvalidated value',()=>{
 const r=simulate(snap());assert.equal(r.tickets.length,8);assert.deepEqual(r,simulate(snap()));
 for(const t of r.tickets){assert.equal(new Set(t.legs.map(l=>l.eventId)).size,t.legs.length);assert.ok(t.stake<=1);}
 assert.equal(r.tickets.find(t=>t.profile==='value').state,'no-bet');
 assert.equal(r.tickets.find(t=>t.profile==='high-risk').legs.length,4);
 assert.ok(r.tickets.find(t=>t.profile==='contrarian').legs.every(l=>l.side==='under'));
});
test('reject stale odds, future evidence, unverified players, and insufficient history',()=>{
 const r=simulate(snap([candidate(1,{quotedAt:'2026-12-08T09:00:00Z'}),candidate(2,{evidenceAt:'2026-12-09T12:00:00Z'}),candidate(3,{identityVerified:false}),candidate(4,{seasonN:5}),candidate(5,{startsAt:asOf})]));
 assert.equal(r.eligibleCount,0);assert.equal(r.excluded.length,5);assert.ok(r.tickets.every(t=>t.state==='no-bet'));
});
test('same-game alternatives cannot fill a parlay; duplicate quote market rejected',()=>{
 const r=simulate(snap([candidate(1),candidate(2,{eventId:'event1'})]));
 assert.equal(r.tickets.find(t=>t.profile==='balanced').state,'no-bet');
 assert.throws(()=>simulate(snap([candidate(1),candidate(1)])),/duplicate market/);
});
test('value requires prior accepted calibration',()=>{
 const c=candidate(1,{calibratedProbability:.7,calibrationAccepted:true,calibrationId:'cal1',calibrationAt:'2026-12-07T00:00:00Z'});
 assert.equal(simulate(snap([c])).tickets.find(t=>t.profile==='value').state,'virtual-ticket');
 assert.equal(simulate(snap([{...c,calibrationAt:'2026-12-10T00:00:00Z'}])).tickets.find(t=>t.profile==='value').state,'no-bet');
});
test('missing or unverified results do not settle',()=>{
 const r=simulate(snap());const s=settle(r,[]);assert.ok(s.tickets.filter(t=>t.stake).every(t=>t.result==='unresolved'&&t.net===null));
 const o={league:'NBA',eventId:'event0',playerId:'player0',metric:'points',value:30,final:false,identityVerified:true,participation:'observed',sourceId:'fixture',observedAt:'2026-12-09T03:00:00Z'};
 assert.ok(settle(r,[o]).tickets.filter(t=>t.stake).every(t=>t.result==='unresolved'));
});
test('settlement and return calculations, no-bets separately tracked',()=>{
 const r=simulate(snap());const observations=snap().candidates.map(c=>({league:'NBA',eventId:c.eventId,playerId:c.playerId,metric:c.metric,value:c.side==='over'?15:5,final:true,identityVerified:true,participation:'observed',sourceId:'fixture',observedAt:'2026-12-09T03:00:00Z'}));
 const s=settle(r,observations);const a=summarize([s]);const high=a.find(x=>x.profile==='high-risk');
 assert.equal(high.legHitRate,1);assert.equal(high.ticketHitRate,1);assert.ok(Math.abs(high.net-(1.8**4-1))<1e-9);assert.equal(a.find(x=>x.profile==='value').noBets,1);
 assert.throws(()=>settle(r,[observations[0],observations[0]]),/duplicate observation/);
});
