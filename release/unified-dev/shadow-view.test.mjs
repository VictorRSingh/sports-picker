import test from 'node:test';
import assert from 'node:assert/strict';
import {namesFrom,displayName,filterRows,pageLink,compare,gameLabel} from './shadow-view.ts';
const player=(id,name)=>({provider_player_id:id,provider_name:name,team:'TOR'});
const event=(players,league='NBA')=>({league,event_id:'1',game_date:'2026-12-10',players});
const row=(id='nba:1',overrides={})=>({eventId:'1',playerId:id,team:'TOR',metric:'points',startsAt:'2026-12-11T00:00:00Z',homeTeam:'Toronto',awayTeam:'Boston',lineup:{role:'starter',recency:'recent-status',evidenceClass:'provider-reported-confirmed'},injuries:{ownStatus:'unknown',teammates:[]},...overrides});
test('exact identity only; conflicting and missing names retain IDs',()=>{
 const n=namesFrom([event([player('nba:1','Alex Player'),player('nba:2','Name A'),player('nba:3',null),player('1','Wrong')]),event([player('nba:2','Name B'),player('nba:1','Alex Player')]),event([player('nba:3','Wrong sport')],'NFL')]);
 assert.equal(displayName('nba:1',n),'Alex Player');assert.equal(displayName('nba:2',n),'nba:2');assert.equal(displayName('nba:3',n),'nba:3');assert.equal(n.size,1);
});
test('combined filters use exact team, metric, game, role and injury evidence',()=>{
 const n=namesFrom([event([player('nba:1','Alex Player')])]);
 const a=row('nba:1',{injuries:{ownStatus:'unknown',teammates:[{playerId:'nba:2',status:'out'}]}});
 const b=row('nba:2',{team:'BOS',metric:'rebounds'});
 const r=filterRows([a,b],{team:'TOR',metric:'points',game:'1',role:'starter',injury:'out',evidence:'confirmed',player:'alex'},n);
 assert.deepEqual(r.filtered,[a]);assert.deepEqual(filterRows([a,b],{injury:'no-reported-out'},n).filtered,[b]);assert.equal(gameLabel(a),'Boston @ Toronto');
});
test('invalid options and repeated query values fail safely; pagination clamps',()=>{
 const rows=Array.from({length:81},(_,i)=>row('nba:'+(i+1)));
 const r=filterRows(rows,{page:'9999',team:['TOR','BOS'],metric:'unsupported'},new Map());
 assert.equal(r.page,3);assert.equal(r.count,3);assert.equal(r.visible.length,1);assert.equal(r.filters.team,'');
 const empty=filterRows(rows,{player:'not found'},new Map());assert.equal(empty.page,1);assert.equal(empty.count,1);assert.equal(empty.visible.length,0);
 assert.equal(pageLink('2026-12-10',{player:'A & B',metric:'points',team:''},2),'?day=2026-12-10&player=A+%26+B&metric=points&page=2');
});
test('paired charts retain sign, zero baseline and valid widths',()=>{
 assert.deepEqual(compare(4,3),{baselineWidth:100,variantWidth:75,improvement:25});
 assert.equal(compare(2,3).improvement,-50);assert.equal(compare(0,0).improvement,null);assert.equal(compare(0,2).variantWidth,100);assert.throws(()=>compare(-1,3));assert.throws(()=>compare(NaN,3));
});
