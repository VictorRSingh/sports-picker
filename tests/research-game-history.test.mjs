import test from 'node:test';
import assert from 'node:assert/strict';
import {historyRows,manualThreshold,summarizeHistory} from '../src/lib/researchGameHistory.ts';
const row=(value,i=0)=>({date:'2026-12-01',team:'ABC',metrics:{pts:value},i});
test('window slices appearances before filtering missing observations',()=>{
 const rows=historyRows(Array.from({length:20},(_,i)=>row(i===18?null:i,i)),'pts',5);
 assert.deepEqual(rows.map(r=>r.value),[15,16,17,null,19]);
 assert.equal(summarizeHistory(rows,17).n,4);
});
test('signed values, zero, equality and missing stay distinct',()=>{
 const rows=historyRows([row(-3),row(0),row(2),row(null),row(NaN)],'pts',5);
 assert.deepEqual(summarizeHistory(rows,0),{n:3,missing:2,mean:-1/3,min:-3,max:2,above:1,equal:1,below:1});
});
test('manual threshold accepts whole and half point values only',()=>{
 for(const [s,v] of [['0',0],['-1.5',-1.5],['107.5',107.5],[' 5.0 ',5],['',null],['1.2',null],['1e2',null],['Infinity',null]])assert.equal(manualThreshold(s),v);
});
test('empty history is not zero',()=>{
 assert.deepEqual(summarizeHistory(historyRows(null,'pts',15),null),{n:0,missing:0,mean:null,min:null,max:null,above:null,equal:null,below:null});
});
