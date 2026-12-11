import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptiveLine} from './adaptive-line.mjs';
import {replay} from './retrospective.mjs';
const row=(i,v=30,m=34)=>({game_id:'h'+i,game_date:new Date(Date.UTC(2026,9,20+i)).toISOString().slice(0,10),player_id:'1',team:'A',opponent:'B',participation:'observed',identity_status:'both',workload:m,metrics:{pts:v}});
test('adaptive line tracks player-specific central statistics and stays half-point',()=>{
 const star=Array.from({length:20},(_,i)=>row(i,30,34)),role=Array.from({length:20},(_,i)=>row(i,8,20));
 assert.equal(adaptiveLine(star,star.slice(-10),'pts').line,30.5);
 assert.equal(adaptiveLine(role,role.slice(-10),'pts').line,8.5);
 const zero=Array.from({length:20},(_,i)=>row(i,0,20));
 assert.equal(adaptiveLine(zero,zero.slice(-10),'pts').line,.5);
 assert.throws(()=>adaptiveLine(star.slice(0,14),star.slice(-10),'pts'),/insufficient/);
});
test('minutes multiplier is bounded and adaptive rationale is invariant to same-day actual',()=>{
 const prior=Array.from({length:16},(_,i)=>row(i,30,i<6?40:15));
 const evidence=adaptiveLine(prior,prior.slice(-10),'pts');assert.ok(evidence.minutesRatio>=.85&&evidence.minutesRatio<=1.15);
 const actual={...row(20,31),game_date:'2026-11-07',game_id:'g1'};
 const opponent={...actual,player_id:'2',team:'B',opponent:'A'};
 const input={version:1,source:'sports_research.nba_games',endExclusive:'2026-12-07',rows:[...prior,actual,opponent]};
 const a=replay(input,{adaptive:true,detailed:true});actual.metrics={pts:5};const b=replay(input,{adaptive:true,detailed:true});
 assert.equal(a.protocol.version,'retro-v2');assert.equal(a.daily[0].candidateDigest,b.daily[0].candidateDigest);
 assert.ok(a.daily[0].candidates>0);
 assert.equal(a.summary.find(p=>p.profile==='value').resolved,0);
});
