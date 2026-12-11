import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const cards=readFileSync(new URL('../src/components/research/FeaturedMarkets.tsx',import.meta.url),'utf8');
test('public cards separate unavailable forecasts from historical frequencies',()=>{
 assert.match(cards,/Recommended side/);
 assert.match(cards,/No pick/);
 assert.match(cards,/Predicted probability/);
 assert.match(cards,/not a predicted probability/);
 assert.doesNotMatch(cards,/prediction-experiment\.json|prospective-shadow/);
});
test('market list is expandable and keyed by player and statistic',()=>{
 assert.match(cards,/visible\.slice\(0,limit\)/);
 assert.match(cards,/Show more markets/);
 assert.match(cards,/key=\{g\.player\+"\|"\+g\.metric\}/);
});
