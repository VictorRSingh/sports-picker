import test from 'node:test';
import assert from 'node:assert/strict';
import {playerImageUrl} from './player-image.ts';
test('NBA thumbnails use exact canonical ID and fixed CDN origin',()=>{
 assert.equal(playerImageUrl('nba:2544'),'https://cdn.nba.com/headshots/nba/latest/260x190/2544.png');
 for(const bad of ['espn:2544','nba:0','nba:01','nba:1/../2','nba:1?x','https://example.invalid','nba:1234567890123',null,2544])assert.equal(playerImageUrl(bad),null);
});
