import test from 'node:test';
import assert from 'node:assert/strict';
import {decodeBookmarks,bookmarkHref,validBookmark} from '../src/lib/researchWorkspace.ts';
const b={league:'NBA',event:'123',player:'nba:456',name:'Example player',savedAt:'2026-12-01T06:00:00Z'};
test('saved bookmark validation and deduplication',()=>{assert.equal(decodeBookmarks(JSON.stringify([b,b,{...b,event:'../invalid'}])).length,1);assert.deepEqual(decodeBookmarks('{invalid'),[]);assert.equal(validBookmark({...b,name:''}),false)});
test('safe private link',()=>assert.equal(bookmarkHref(b),'/research-preview/prices?league=NBA&event=123&player=nba%3A456#player-context'));
