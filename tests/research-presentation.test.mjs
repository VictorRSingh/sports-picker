import test from 'node:test';
import assert from 'node:assert/strict';
import {description,formatNumber,metricLabel,researchState} from '../src/lib/researchPresentation.ts';
test('zero distinct from missing',()=>{assert.equal(formatNumber(0),'0');assert.equal(formatNumber(null),'—');assert.equal(formatNumber(undefined),'—');assert.equal(formatNumber(NaN),'—')});
test('sample sizes and scope',()=>{let s=description({season:{n:10,mean:12},last_five_appearances:{n:4,mean:15}});assert.match(s,/10 eligible/);assert.match(s,/Recent 4/);assert.match(s,/not a forecast/)});
test('empty evidence',()=>{assert.match(description({season:{n:0,mean:null}}),/No eligible/);assert.match(description({season:{n:3,mean:0}}),/Recent sample unavailable/)});
test('human-readable stats and identity flags',()=>{assert.equal(metricLabel('receiving_yards'),'Receiving yards');assert.equal(researchState('unmapped_identity'),'Identity unresolved');assert.equal(researchState('invalid'),'Unknown')});
