import test from 'node:test';
import assert from 'node:assert/strict';
import {validSelection,decodeSelections,selectionResult,summarizeSelections} from '../src/lib/researchSelections.ts';
const s={id:'abcdabcd-1234-4567-8abc-123456789012',group:'December 6',league:'NFL',event:'123',player:'espn:123',name:'Example',metric:'receiving_yards',side:'over',line:40.5,quoteId:null,book:'Manual entry',recordedAt:'2026-12-06T17:00:00Z',observed:null,observedAt:null};
const observed=(value,side='over',line=40.5)=>({...s,side,line,observed:value,observedAt:'2026-12-06T22:00:00Z'});
test('validation requires exact league identity, supported side and finite half-point threshold',()=>{
 assert.equal(validSelection(s),true);
 for(const v of [{...s,player:'nba:123'},{...s,line:NaN},{...s,line:40.2},{...s,side:'unknown'},{...s,observed:0},{...s,event:'../bad'}])assert.equal(validSelection(v),false);
});
test('storage decoding deduplicates and rejects malformed records',()=>{
 assert.equal(decodeSelections(JSON.stringify([s,s,{...s,line:2.2}])).length,1);
 assert.deepEqual(decodeSelections('not-json'),[]);
});
test('pending, zero, signed values and equality remain distinct',()=>{
 assert.equal(selectionResult(s),'pending');
 assert.equal(selectionResult(observed(0)),'below');
 assert.equal(selectionResult(observed(-3,'under',-2.5)),'below');
 assert.equal(selectionResult(observed(40,'over',40)),'equal');
});
test('summaries count observed threshold direction without inferring settlement',()=>{
 assert.deepEqual(summarizeSelections([s,observed(45),observed(20,'under'),observed(50,'under'),observed(40,'over',40)]),{pending:1,matching:2,opposite:1,equal:1});
});
