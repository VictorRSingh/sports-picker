import test from 'node:test';
import assert from 'node:assert/strict';
import {groupMarkets,recentCounts} from '../src/lib/researchMarketCards.ts';
const q={quote_id:'a',event_id:'1',player_id:'nba:123',provider_name:'Example',metric:'pts',side:'over',line:'10.5',bookmaker:'fanduel',american_price:-110,source_updated_at:null,fetched_at:'2026-12-01T06:00:00Z'};
test('group exact identities and preserve both sides',()=>{const groups=groupMarkets([q,{...q,quote_id:'b',side:'under'},{...q,player_id:null},{...q,player_id:'nba:456'}]);assert.equal(groups.length,2);assert.equal(groups[0].quotes.length,2);assert.equal(groups[1].player,'nba:456')});
test('historical counts retain equality, zero, missing and signed values',()=>{assert.deepEqual(recentCounts([0,1,2,null,NaN,-3],1),{n:4,above:1,equal:1,below:2});assert.deepEqual(recentCounts([],1),{n:0,above:0,equal:0,below:0})});
