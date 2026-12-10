import test from 'node:test';
import assert from 'node:assert/strict';
import {replay} from './retrospective.mjs';
function fixture(){
 const rows=[];
 for(let i=0;i<16;i++){
  const day=new Date(Date.UTC(2026,9,20+i)).toISOString().slice(0,10);
  rows.push({game_id:'h'+i,game_date:day,player_id:'1',team:'A',opponent:'B',participation:'observed',identity_status:'both',workload:20,metrics:{pts:20,reb:5,ast:4,fg3m:2,stl:1,blk:0}});
 }
 rows.push({game_id:'g1',game_date:'2026-11-07',player_id:'1',team:'A',opponent:'B',participation:'observed',identity_status:'both',workload:20,metrics:{pts:20,reb:5,ast:4,fg3m:2,stl:1,blk:0}});
 rows.push({game_id:'g1',game_date:'2026-11-07',player_id:'2',team:'B',opponent:'A',participation:'observed',identity_status:'both',workload:25,metrics:{pts:10}});
 return {version:1,source:'sports_research.nba_games',endExclusive:'2026-12-07',rows};
}
test('same-day outcomes cannot affect candidate pool',()=>{
 const x=fixture(),a=replay(x);
 x.rows.at(-2).metrics={pts:0,reb:0,ast:0,fg3m:0,stl:0,blk:20};
 const b=replay(x);
 assert.equal(a.daily[0].candidateDigest,b.daily[0].candidateDigest);
 assert.ok(a.daily[0].candidates>0);
 assert.equal(a.daily.length,30);
 assert.ok(a.summary.find(p=>p.profile==='value').abstained===30);
 assert.equal(a.summary.find(p=>p.profile==='value').ticketAccuracy,null);
});
test('duplicate game rows rejected and input order irrelevant to evaluation',()=>{
 const x=fixture(),a=replay(x);
 x.rows.reverse();const b=replay(x);
 assert.deepEqual(a.daily,b.daily);
 x.rows.push(x.rows[0]);assert.throws(()=>replay(x),/duplicate/);
});
test('absent participation is unresolved, not an automatic loss or zero',()=>{
 const x=fixture();x.rows.at(-2).participation='zero_minutes';const a=replay(x);
 const p=a.daily[0].results.find(r=>r.profile==='conservative');
 assert.equal(p.state,'unresolved');assert.equal(p.unresolved,1);
});

test('detailed replay retains original summary and records actual outcomes separately',()=>{
 const x=fixture(),old=replay(x),d=replay(x,{detailed:true});
 const strip={...d,daily:d.daily.map(day=>({...day,results:day.results.map(({reason,rankedCount,distinctGames,selections,...r})=>r)}))};
 assert.deepEqual(strip,old);
 const c=d.daily[0].results.find(r=>r.profile==='conservative');
 assert.equal(c.selections.length,1);
 assert.equal(c.selections[0].result,'correct');
 assert.ok(Number.isSafeInteger(c.selections[0].observed));
 assert.equal(c.selections[0].seasonN,16);
 assert.equal(c.selections[0].recentN,10);
 assert.match(c.reason,/frozen rank/);
 const v=d.daily[0].results.find(r=>r.profile==='value');
 assert.equal(v.selections.length,0);assert.match(v.reason,/calibration/);
});
test('detailed selections do not use same-day outcomes in rationale and preserve missing actuals',()=>{
 const x=fixture(),a=replay(x,{detailed:true}).daily[0].results.find(r=>r.profile==='conservative').selections[0];
 x.rows.at(-2).participation='zero_minutes';
 const b=replay(x,{detailed:true}).daily[0].results.find(r=>r.profile==='conservative').selections[0];
 const {observed:oa,result:ra,outcomeReason:xa,...before}=a;
 const {observed:ob,result:rb,outcomeReason:xb,...after}=b;
 assert.deepEqual(after,before);assert.equal(ob,null);assert.equal(rb,'unresolved');assert.ok(xb);
});
