import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const hooks=registerHooks({resolve(specifier,context,nextResolve){return nextResolve(specifier==='./researchPresentation'&&context.parentURL?.endsWith('/researchTrends.ts')?specifier+'.ts':specifier,context)}});
const {windows,trend}=await import('../src/lib/researchTrends.ts');
hooks.deregister();
test('zero and missing stay distinct',()=>{const w=windows({season:{n:3,mean:0},last_five_appearances:{n:0,mean:0}});assert.equal(w[0].mean,0);assert.equal(w[2].mean,null)});
test('only compare sufficient windows',()=>{assert.match(trend({preceding_ten_appearances:{n:2,mean:3},last_five_appearances:{n:4,mean:5}}),/Not enough/);assert.match(trend({preceding_ten_appearances:{n:10,mean:2.1},last_five_appearances:{n:5,mean:2.8}}),/0.7 higher/)});
