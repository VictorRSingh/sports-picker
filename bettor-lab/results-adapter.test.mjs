import test from 'node:test';
import assert from 'node:assert/strict';
import {buildObservations} from './results-adapter.mjs';
import {settle, simulate} from './engine.mjs';

const leg = (patch={}) => ({league:'NBA',eventId:'event-1',playerId:'101',metric:'points',side:'over',line:20.5,startsAt:'2026-12-07T23:00:00Z',identityVerified:true,nbaGameId:'0022600001',teamTricode:'TOR',...patch});
const run = (l=leg()) => ({version:'bl1-v1',mode:'simulation-only',tickets:[{state:'virtual-ticket',profile:'fixture',stake:1,legs:[l],combinedOdds:2}]});
const box = (patch={}) => ({game:{gameId:'0022600001',gameStatus:3,gameTimeUTC:'2026-12-07T23:00:00Z',homeTeam:{teamCity:'Toronto',teamName:'Raptors',teamTricode:'TOR',players:[{personId:101,played:'1',statistics:{points:'25',reboundsTotal:'7',assists:'4',threePointersMade:'3'}}]},awayTeam:{teamCity:'Boston',teamName:'Celtics',teamTricode:'BOS',players:[]},...patch}});
const pbp = (actions=[{period:1,actionType:'period',subType:'start',timeActual:'2026-12-07T23:08:00Z'}]) => ({game:{gameId:'0022600001',actions}});
const asOf='2026-12-08T02:00:00Z';

test('maps exact full-game metric after final, identity, participation and timing checks; engine can settle it',()=>{
 const built=buildObservations({run:run(),boxscores:[box()],playByPlay:[pbp()],asOf});
 assert.equal(built.observations.length,1);
 assert.deepEqual(built.observations[0],{league:'NBA',eventId:'event-1',playerId:'101',metric:'points',value:25,final:true,identityVerified:true,participation:'observed',sourceId:'nba-liveData:0022600001',observedAt:'2026-12-08T02:00:00.000Z'});
 const sourceRun=simulate({asOf:'2026-12-07T22:00:00Z',sourceId:'fixture',candidates:[{league:'NBA',eventId:'event-1',playerId:'101',metric:'points',side:'over',line:20.5,odds:2,book:'fixture',quoteId:'q',evidenceId:'e',startsAt:'2026-12-07T23:00:00Z',quotedAt:'2026-12-07T22:00:00Z',evidenceAt:'2026-12-07T22:00:00Z',historyThrough:'2026-12-07T21:00:00Z',identityVerified:true,availability:'available',seasonN:20,seasonHits:16,recentN:10,recentHits:8,minutesStability:.9,matchupScore:.8,nbaGameId:'0022600001',teamTricode:'TOR'}]});
 const out=buildObservations({run:sourceRun,boxscores:[box()],playByPlay:[pbp()],asOf});
 assert.ok(settle(sourceRun,out.observations).tickets.some(t=>t.result==='win'));
});

test('DNP, missing row, nonfinal, postponed, and absent actual start stay unresolved',()=>{
 const cases=[
  [box({homeTeam:{...box().game.homeTeam,players:[{personId:101,played:'0',statistics:{points:'0'}}]}}),pbp(),'DNP'],
  [box({gameStatus:2}),pbp(),'final'],
  [box({gameStatus:0}),pbp(),'postponed'],
  [box({homeTeam:{...box().game.homeTeam,players:[]}}),pbp(),'missing'],
  [box(),pbp([]),'actual game start']
 ];
 for(const [b,p,reason] of cases){const r=buildObservations({run:run(),boxscores:[b],playByPlay:[p],asOf});assert.equal(r.observations.length,0);assert.match(r.diagnostics[0].reason,new RegExp(reason,'i'));}
});

test('identity, event, duplicate source records, ambiguous player rows and stat values are rejected',()=>{
 const invalids=[
  [run(leg({identityVerified:false})),[box()],[pbp()],'identity'],
  [run(leg({teamTricode:'XXX'})),[box()],[pbp()],'team'],
  [run(),[box(),box()],[pbp()],'ambiguous'],
  [run(),[box({homeTeam:{...box().game.homeTeam,players:[...box().game.homeTeam.players,...box().game.homeTeam.players]}})],[pbp()],'ambiguous'],
  [run(leg({metric:'points+rebounds'})),[box()],[pbp()],'stat definition'],
  [run(),[box({homeTeam:{...box().game.homeTeam,players:[{personId:101,played:'1',statistics:{points:'25.5'}}]}})],[pbp()],'statistic']
 ];
 for(const [r,b,p,reason] of invalids){const x=buildObservations({run:r,boxscores:b,playByPlay:p,asOf});assert.equal(x.observations.length,0);assert.match(x.diagnostics[0].reason,new RegExp(reason,'i'));}
});

test('duplicate legs across profiles emit one engine-compatible observation',()=>{
 const x=buildObservations({run:{...run(),tickets:[run().tickets[0],run().tickets[0]]},boxscores:[box()],playByPlay:[pbp()],asOf});
 assert.equal(x.observations.length,1);
});
