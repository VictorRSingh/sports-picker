import test from 'node:test';
import assert from 'node:assert/strict';
import {groupMarkets,recentCounts,compareQuotes} from '../src/lib/researchMarketCards.ts';
const q={quote_id:'a',event_id:'1',player_id:'nba:123',provider_name:'Example',metric:'pts',side:'over',line:'10.5',bookmaker:'fanduel',american_price:-110,source_updated_at:null,fetched_at:'2026-12-01T06:00:00Z'};
test('group exact identities and preserve both sides',()=>{const groups=groupMarkets([q,{...q,quote_id:'b',side:'under'},{...q,player_id:null},{...q,player_id:'nba:456'}]);assert.equal(groups.length,2);assert.equal(groups[0].quotes.length,2);assert.equal(groups[1].player,'nba:456')});
test('historical counts retain equality, zero, missing and signed values',()=>{assert.deepEqual(recentCounts([0,1,2,null,NaN,-3],1),{n:4,above:1,equal:1,below:2});assert.deepEqual(recentCounts([],1),{n:0,above:0,equal:0,below:0})});

test('comparison keeps game states and capture times separate',()=>{
 const rows=compareQuotes([{...q,live:false},{...q,quote_id:'b',side:'under',live:false},{...q,quote_id:'c',side:'under',live:true},{...q,quote_id:'d',side:'under',live:false,fetched_at:'2026-12-01T07:00:00Z'},{...q,quote_id:'e',line:'12.5',live:false},{...q,quote_id:'f',bookmaker:'draftkings',live:false}]);
 assert.equal(rows.length,5);
 const paired=rows.find(r=>r.over.length&&r.under.length);
 assert.equal(paired.over[0].quote_id,'a');assert.equal(paired.under[0].quote_id,'b');
});
test('comparison preserves conflicting quotes and rejects invalid prices or lines',()=>{
 const rows=compareQuotes([q,{...q,quote_id:'b',american_price:120},{...q,quote_id:'c',american_price:12},{...q,quote_id:'d',line:''},{...q,quote_id:'e',line:'3.7'},q]);
 assert.equal(rows.length,1);assert.deepEqual(rows[0].over.map(r=>r.american_price),[-110,120]);assert.equal(rows[0].under.length,0);
});
