import test from 'node:test';
import assert from 'node:assert/strict';
import {selectMainLines} from './main-line.mjs';
function fixture(){
 const candidates=[],marketQuotes=new Map();
 function add(book,line,over,under,eventId='game',playerId='p',metric='threes'){
  const c={eventId,playerId,metric,line,side:'over',odds:over,book,evidence:{}};
  const k=JSON.stringify([eventId,playerId,metric,line]);let m=marketQuotes.get(k);
  if(!m){m=new Map();marketQuotes.set(k,m);candidates.push(c,{...c,side:'under',odds:under});}
  m.set(book,{over:c,under:{...c,side:'under',odds:under}});
 }
 return {add,candidates,marketQuotes};
}
test('main line uses one balanced vote per book; rejects attractive alternate lines',()=>{
 const f=fixture();
 for(const b of ['a','b','c','d']){
  f.add(b,1.5,1.85,1.95);f.add(b,2.5,3.2,1.35);f.add(b,.5,1.2,4.5);
 }
 const r=selectMainLines(f.candidates,f.marketQuotes);
 assert.equal(r.candidates.length,2);assert.ok(r.candidates.every(x=>x.line===1.5));
 assert.equal(r.candidates[0].evidence.mainLine.bookCount,4);
 assert.equal(r.diagnostics.excluded,4);
});
test('rejects tie, insufficient books, and ambiguous same-book lines',()=>{
 const f=fixture();for(const b of ['a','b','c','d']){f.add(b,1.5,1.9,1.9);f.add(b,2.5,1.9,1.9);}
 assert.equal(selectMainLines(f.candidates,f.marketQuotes).candidates.length,0);
 const g=fixture();for(const b of ['a','b'])g.add(b,1.5,1.9,1.9);
 assert.equal(selectMainLines(g.candidates,g.marketQuotes).candidates.length,0);
 const h=fixture();for(const b of ['a','b','c'])h.add(b,1.5,1.9,1.9);for(const b of ['d','e','f'])h.add(b,2.5,1.9,1.9);
 assert.equal(selectMainLines(h.candidates,h.marketQuotes).candidates.length,0);
});
test('groups by event/player/stat and requires paired odds',()=>{
 const f=fixture();for(const b of ['a','b','c']){f.add(b,1.5,1.9,1.9);f.add(b,3.5,1.9,1.9,'game2');}
 const r=selectMainLines(f.candidates,f.marketQuotes);assert.equal(r.diagnostics.confirmed,2);
 assert.equal(r.candidates.length,4);
 const q=f.marketQuotes.get(JSON.stringify(['game','p','threes',1.5]));delete q.get('a').under;
 assert.equal(selectMainLines(f.candidates,f.marketQuotes).diagnostics.confirmed,1);
});
