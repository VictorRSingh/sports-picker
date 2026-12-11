import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {simulate,settle} from './engine.mjs';
import {capture,appendSettlement,readCapture,readSettlements,report} from './ledger.mjs';
import {buildSnapshot} from './data-adapter.mjs';
import {buildFreshSnapshot} from './fresh-source.mjs';
import {buildObservations} from './results-adapter.mjs';
import {torontoDateTime,plan,missed} from './scheduler.mjs';
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const dir=resolve(process.env.BETTOR_LAB_STORE||'bettor-lab/local-runs');
const [action,arg,extra]=process.argv.slice(2);
const print=x=>console.log(JSON.stringify(x,null,2));
async function loadSnapshot(root,asOf){
 const [rawResearch,rawOdds,rawContext]=await Promise.all(['research','odds','price-context'].map(x=>readFile(join(root,x+'.json'),'utf8')));
 const sourceId=createHash('sha256').update(rawContext).digest('hex');
 let history;try{history=await read(join(root,'bettor-history.json'));}catch(e){if(e.code!=='ENOENT')throw e;} 
 return buildSnapshot({research:JSON.parse(rawResearch),odds:JSON.parse(rawOdds),context:JSON.parse(rawContext),rawResearch,rawOdds,asOf,sourceId,history});
}
try {
 if(action==='preview-morning'){ 
  const snapshot=buildFreshSnapshot(await read(arg||'.cache/desktop-research/bettor-source.json'),new Date().toISOString(),{cohort:'morning-v1'});
  const run=simulate(snapshot);
  print({mode:run.mode,cohort:run.cohort,eligible:run.eligibleCount,diagnostics:snapshot.diagnostics,profileStates:run.tickets.map(t=>({profile:t.profile,state:t.state})),recorded:false});
 }else if(action==='preview-fresh'){
  const snapshot=buildFreshSnapshot(await read(arg||'.cache/desktop-research/bettor-source.json'),new Date().toISOString());
  const run=simulate(snapshot);
  print({mode:run.mode,asOf:run.asOf,eligible:run.eligibleCount,diagnostics:snapshot.diagnostics,tickets:run.tickets.map(t=>({profile:t.profile,state:t.state,reason:t.reason}))});
 }else if(action==='preview'){
  const snapshot=await loadSnapshot(arg||'.cache/desktop-research',new Date().toISOString());
  const run=simulate(snapshot);
  print({mode:run.mode,asOf:run.asOf,eligible:run.eligibleCount,joined:snapshot.diagnostics.joins,historyMatched:snapshot.diagnostics.historyMatched??0,workloadMatched:snapshot.diagnostics.workloadMatched??0,exclusionCounts:Object.fromEntries([...new Set(run.excluded.map(x=>x.reason))].map(r=>[r,run.excluded.filter(x=>x.reason===r).length])),diagnostics:snapshot.diagnostics.sources,unavailableReasons:[...new Set(snapshot.diagnostics.unavailable.map(x=>x.includes(': ')?x.split(': ').at(-1):x))],rejectedCount:snapshot.diagnostics.rejected.length,tickets:run.tickets.map(t=>({profile:t.profile,state:t.state,reason:t.reason}))});
 }else if(action==='capture'||action==='freeze'){
  const now=new Date(), snapshot=action==='freeze'?await loadSnapshot(arg||'.cache/desktop-research',now.toISOString()):await read(arg);
  const run=simulate(snapshot), day=torontoDateTime(run.asOf).day;
  if(day!==torontoDateTime(now).day||Math.abs(now.getTime()-Date.parse(run.asOf))>5*60000)throw Error('capture timestamp must be current Toronto date and time');
  if(action==='freeze'&&torontoDateTime(now).minute!==450)throw Error('scheduled freeze must occur at 07:30 Toronto time');
  if(action==='freeze'&&run.eligibleCount===0)throw Error('no eligible evidence; no experimental capture created');
  await capture(dir,day,snapshot,run);
  print(run);
 }else if(action==='settle'||action==='settle-final'){
  const {run}=await readCapture(dir,arg);
  const input=await read(extra);
  const observations=action==='settle-final'?buildObservations({run,boxscores:input.boxscores,playByPlay:input.playByPlay,asOf:new Date().toISOString()}).observations:input;
  if(!Array.isArray(observations)||observations.some(o=>Date.parse(o.observedAt)>Date.now()))throw Error('invalid or future observation');
  const prior=(await readSettlements(dir,arg)).at(-1)?.report;
  if(prior&&!prior.tickets.some(t=>t.result==='unresolved'))throw Error('final settlement already recorded');
  const next=settle(run,observations);
  await appendSettlement(dir,arg,next);
  print(next);
  if(next.tickets.some(t=>t.result==='unresolved'))process.exitCode=2;
 }else if(action==='report'){
  print(await report(dir));
 }else if(action==='schedule-preview'){
  const now=new Date();print({mode:'simulation-only',now:now.toISOString(),due:plan(now),missed:missed(now),activated:false});
 }else throw Error('usage: node bettor-lab/cli.mjs preview [PROJECTION_DIR] | preview-fresh [CAPTURE.json] | preview-morning [CAPTURE.json] | capture SNAPSHOT.json | freeze [PROJECTION_DIR] | settle YYYY-MM-DD OBSERVATIONS.json | settle-final YYYY-MM-DD FINAL_FEEDS.json | report | schedule-preview');
}catch(e){console.error(e.message);process.exitCode=1;}
