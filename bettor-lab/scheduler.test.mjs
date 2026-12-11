import test from 'node:test';
import assert from 'node:assert/strict';
import {plan,missed,runAction,torontoDateTime} from './scheduler.mjs';

const instant=s=>Date.parse(s);
test('Toronto schedule is civil-time based across standard time and DST',()=>{
  assert.equal(torontoDateTime('2026-01-15T12:00:00Z').minute,420);
  assert.equal(torontoDateTime('2026-07-15T11:00:00Z').minute,420);
  assert.equal(plan('2026-07-15T11:00:00Z')[0].action,'collect');
  assert.deepEqual(plan('2026-03-08T11:30:00Z').map(x=>x.action),['freeze']);
});
test('freeze is due at 07:30, late collection is never rescheduled, evening settle checks final status',()=>{
  assert.deepEqual(plan('2026-01-15T12:30:00Z').map(x=>x.action),['freeze']);
  assert.deepEqual(missed('2026-01-15T12:30:00Z').map(x=>x.action),['collect']);
  assert.deepEqual(plan('2026-01-16T01:00:00Z').map(x=>x.action),['settle']);
  assert.equal(plan('2026-01-16T01:00:00Z',{completed:['2026-01-15:collect','2026-01-15:freeze']})[0].action,'settle');
});
test('runner retries with rate limiting, persists attempts, and completes idempotently',async()=>{
  let attempt=0,completed=false,lock=false, sleeps=[],rates=0;
  const attempts={};
  const store={acquire:async()=>lock?null:(lock=true,'lease'),release:async()=>{lock=false},isComplete:async()=>completed,getAttempt:async id=>attempts[id],setAttempt:async(id,v)=>{attempts[id]=v},complete:async()=>{completed=true}};
  const task={id:'2026-01-15:freeze',day:'2026-01-15',action:'freeze'};
  const deps={store,now:()=>instant('2026-01-15T12:30:00Z'),sleep:async ms=>sleeps.push(ms),rateLimit:async()=>{rates++},operations:{freeze:async()=>{if(++attempt<3)throw Error('synthetic');return 'frozen'}}};
  const result=await runAction(task,deps,{retryBaseMs:10,retryMaxMs:100,minRetryIntervalMs:0});
  assert.equal(result.status,'complete');assert.equal(result.attempts,3);assert.equal(rates,3);assert.deepEqual(sleeps,[10,20]);
  assert.deepEqual(await runAction(task,deps),{status:'complete',id:task.id,duplicate:true});
});
test('runner handles lock contention, final pending, exhausted failures, and late capture guard',async()=>{
  const task={id:'2026-01-15:settle',day:'2026-01-15',action:'settle'};
  const store={acquire:async()=>null,release:async()=>{},isComplete:async()=>false,getAttempt:async()=>null,setAttempt:async()=>{},complete:async()=>{}};
  assert.equal((await runAction(task,{store,operations:{settle:async()=>{} }})).status,'locked');
  store.acquire=async()=> 'lease';
  assert.equal((await runAction(task,{store,operations:{settle:async()=>{}},finalStatus:async()=>false})).status,'pending-final');
  let calls=0;
  const failed=await runAction(task,{store,operations:{settle:async()=>{calls++;throw Error('offline')}},sleep:async()=>{},now:()=>instant('2026-01-15T14:00:00Z')},{maxAttempts:2,retryBaseMs:1});
  assert.equal(failed.status,'failed');assert.equal(calls,2);
  const capture={id:'2026-01-15:collect',day:'2026-01-15',action:'collect'};
  const late=await runAction(capture,{store,operations:{collect:async()=>{throw Error('must not run')}},now:()=>instant('2026-01-16T12:00:00Z')});
  assert.equal(late.status,'missed');
});

test('late freeze and retries beyond morning window never invoke operations',async()=>{
 const store={acquire:async()=> 'lease',release:async()=>{},isComplete:async()=>false,getAttempt:async()=>null,setAttempt:async()=>{},complete:async()=>{}};
 let calls=0;
 const task={id:'2026-01-15:freeze',day:'2026-01-15',action:'freeze'};
 const deps={store,operations:{freeze:async()=>{calls++;throw Error('must not execute');}},now:()=>Date.parse('2026-01-15T12:31:00Z')};
 assert.equal((await runAction(task,deps)).status,'missed');assert.equal(calls,0);
});
