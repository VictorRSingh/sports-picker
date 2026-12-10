import test from 'node:test';
import assert from 'node:assert/strict';
import {exposure} from './v3-exposure.mjs';
const a={eventId:'1',playerId:'7',metric:'points',line:20.5,side:'under'},b={eventId:'2',playerId:'8',metric:'assists',line:4.5,side:'over'};
const ticket=(profile,legs)=>({profile,state:'virtual-ticket',legs});
test('identical tickets insensitive to leg order and exposure denominators accurate',()=>{
 const r=exposure({mode:'simulation-only',tickets:[ticket('a',[a,b]),ticket('b',[b,a]),ticket('c',[a])]});
 assert.equal(r.legs,5);assert.equal(r.uniqueMarkets,2);assert.equal(r.players[0].ticketCount,3);assert.equal(r.players[0].legShare,.6);assert.deepEqual(r.identicalTicketGroups,[['a','b']]);
});
test('different thresholds are separate markets but shared player',()=>{
 const r=exposure({mode:'simulation-only',tickets:[ticket('a',[a]),ticket('b',[{...a,line:21.5}])]});
 assert.equal(r.uniqueMarkets,2);assert.equal(r.uniquePlayers,1);assert.equal(r.players[0].ticketCount,2);assert.deepEqual(r.identicalTicketGroups,[]);
});
test('empty and invalid inputs',()=>{
 assert.equal(exposure({mode:'simulation-only',tickets:[{profile:'a',state:'no-bet',legs:[]}]}).legs,0);
 assert.throws(()=>exposure({mode:'live',tickets:[]}));
 assert.throws(()=>exposure({mode:'simulation-only',tickets:[ticket('a',[a]),ticket('a',[b])]}));
});
