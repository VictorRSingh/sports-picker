import test from 'node:test';
import assert from 'node:assert/strict';
import {digest} from './v3-shadow.mjs';
import {prepareRequest,settle} from './v3-shadow-settlement.mjs';
const start='2026-12-11T00:00:00Z',later='2026-12-11T03:00:00Z',done='2026-12-11T06:00:00Z';
const wrap=a=>({digest:digest(a),payload:a});
function archive(){
 const row={eventId:'1',nbaGameId:'0022600001',startsAt:start,homeTeam:'Home',awayTeam:'Away',team:'HOM',playerId:'nba:7',metric:'points',baseline:15,estimate:17.5,active:true,lineup:{recency:'older-status-provisional'},injuries:{teammates:[{status:'out'}]}};
 return wrap({version:'v3-shadow-v1',mode:'research-only',day:'2026-12-10',frozenAt:'2026-12-10T22:13:22Z',sourceDigest:'a'.repeat(64),rows:[row,{...row,metric:'rebounds',baseline:5,estimate:6},{...row,eventId:'2',nbaGameId:'0022600002',startsAt:later}]});
}
function result(id='1',observedAt='2026-12-11T03:00:00Z'){
 return {version:1,source:'PropLine API',observedAt,events:[{eventId:id,status:'final',startsAt:id==='1'?start:later,homeTeam:'Home',awayTeam:'Away',homeTricode:'HOM',awayTricode:'AWY',sourceSha256:'b'.repeat(64),players:[{playerId:'nba:7',team:'HOM',minutes:40,metrics:{points:20,rebounds:7}}]}]};
}
test('plan only due events, dedup metrics, do not alter archive',()=>{
 const a=archive(),before=digest(a);
 assert.equal(prepareRequest(a,'2026-12-10T23:00:00Z').request.events.length,0);
 const p=prepareRequest(a,'2026-12-11T02:00:00Z');assert.equal(p.request.events.length,1);assert.equal(p.summary.notDueEvents,1);assert.equal(p.request.events[0].eventId,'1');
 assert.equal(prepareRequest(a,done).request.events.length,2);assert.equal(digest(a),before);
});
test('archive digest and duplicate row identity checked',()=>{
 const a=archive();a.payload.rows[0].baseline=99;assert.throws(()=>prepareRequest(a,done),/invalid frozen archive/);
 const b=archive().payload;b.rows.push({...b.rows[0]});assert.throws(()=>prepareRequest(wrap(b),done),/duplicate frozen metric/);
});
test('conflicting event identity rejected',()=>{
 const a=archive().payload;a.rows[1].nbaGameId='0022600999';assert.throws(()=>prepareRequest(wrap(a),done),/conflicting frozen event/);
});
test('partial settlement preserves unresolved and paired scores',()=>{
 const a=archive(),before=digest(a),r=settle(a,[result()],done);
 assert.equal(r.frozenRows,3);assert.equal(r.settledRows,2);assert.equal(r.unresolvedRows,1);assert.equal(r.unresolved['final event unavailable'],1);assert.equal(r.scores.points.baselineMAE,5);assert.equal(r.scores.points.variantMAE,2.5);assert.equal(r.archiveDigest,a.digest);assert.equal(digest(a),before);
});
test('multiple batches merge once without repeated events or metrics',()=>{
 const a=archive(),r=result(),s=settle(a,[r,r,result('2',done)],done);assert.equal(s.settledRows,3);assert.equal(s.finalEvents,2);assert.equal(s.batchDigests.length,2);assert.equal(s.scores.points.n,2);
});
test('conflicting normalized finals cannot overwrite prior evidence',()=>{
 const a=archive(),r=result(),s=result();s.events[0].players[0].metrics.points=21;
 assert.throws(()=>settle(a,[r,s],done),/conflicting final event evidence/);
});
test('future or early final, non-final and wrong metadata rejected',()=>{
 const a=archive();assert.throws(()=>settle(a,[result('1','2026-12-11T07:00:00Z')],done),/invalid provider batch/);
 const r=result('1','2026-12-11T01:59:00Z');assert.equal(settle(a,[r],done).settledRows,0);
 const s=result();s.events[0].status='live';assert.equal(settle(a,[s],done).settledRows,0);
 const t=result();t.events[0].homeTeam='Wrong';assert.equal(settle(a,[t],done).settledRows,0);
});
test('ambiguous player, wrong team, missing or fractional metric never counted',()=>{
 const a=archive(),r=result();r.events[0].players.push({...r.events[0].players[0],team:'AWY'});assert.equal(settle(a,[r],done).settledRows,0);
 const s=result();s.events[0].players[0].team='AWY';assert.equal(settle(a,[s],done).settledRows,0);
 const t=result();t.events[0].players[0].metrics.points=20.5;assert.equal(settle(a,[t],done).settledRows,1);
 const u=result();u.events[0].players[0].minutes=0;assert.equal(settle(a,[u],done).settledRows,0);
});
