import {resolve,join} from 'node:path';
import {readFile,writeFile,mkdir,link,unlink} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {buildFreshSnapshot} from './fresh-source.mjs';
import {simulate,settle} from './engine.mjs';
import {capture,readCapture,readSettlements,appendSettlement,report} from './ledger.mjs';
import {providerRequest,providerObservations} from './provider-results.mjs';
import {torontoDateTime} from './scheduler.mjs';
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const key=o=>JSON.stringify([o.league,o.eventId,o.playerId,o.metric]);
export const morningRoot=()=>resolve(process.env.BETTOR_LAB_MORNING_STORE||'bettor-lab/local-morning-runs');
const strictRoot=()=>resolve(process.env.BETTOR_LAB_STORE||'bettor-lab/local-runs');
function checkRoot(root){if(resolve(root)===strictRoot())throw Error('morning and strict archive must be separate');}
export async function freezeMorning(root,source,now=new Date(),{linePolicy}={}){
 checkRoot(root);
 const local=torontoDateTime(now);
 if(local.minute!==450)throw Error('morning freeze only at 07:30 Toronto time');
 const asOf=new Date(now).toISOString(),snapshot=buildFreshSnapshot(source,asOf,{cohort:'morning-v1',strategyVersion:'morning-strategies-v2',linePolicy});
 if(!Object.values(snapshot.diagnostics.feedFreshness).every(Boolean))throw Error('missing or stale feeds');
 snapshot.candidates=snapshot.candidates.filter(c=>Date.parse(c.startsAt)-Date.parse(asOf)>=7200000);
 const run=simulate(snapshot);providerRequest(run);
 return capture(root,local.day,snapshot,run);
}
export async function morningCapture(root,day){
 checkRoot(root);const c=await readCapture(root,day);
 if(c.run.cohort!=='morning-v1')throw Error('not a morning cohort archive');
 return c;
}
export async function settleMorning(root,day,providerResult,now=new Date().toISOString()){
 const {run}=await morningCapture(root,day);
 const entries=await readSettlements(root,day),prior=entries.at(-1)?.report;
 if(prior&&!prior.tickets.some(t=>t.result==='unresolved'))return {state:'already-final',report:prior};
 const {observations,diagnostics}=providerObservations(run,providerResult,{now});
 const accumulated=new Map();
 for(const l of prior?.tickets.flatMap(t=>t.legs)??[])if(l.observation)accumulated.set(key(l.observation),l.observation);
 let added=0;
 for(const o of observations){
  const old=accumulated.get(key(o));
  if(old&&old.value!==o.value)throw Error('conflicting provider correction; manual review required');
  if(!old){accumulated.set(key(o),o);added++;}
 }
 const next=settle(run,[...accumulated.values()]);
 if(prior&&!added)return {state:'unchanged',report:prior,diagnostics};
 // Keep the provider payload (including nonfinal/missing diagnostics) separately from the report.
 const dir=join(root,day,'provider-evidence');await mkdir(dir,{recursive:true});
 const envelope={digest:digest(providerResult),payload:providerResult};
 const file=join(dir,envelope.digest+'.json'),tmp=join(dir,randomUUID()+'.tmp');
 try{await writeFile(tmp,JSON.stringify(envelope),{flag:'wx'});try{await link(tmp,file);}catch(e){if(e.code!=='EEXIST')throw e;}}
 finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
 await appendSettlement(root,day,next);
 return {state:next.tickets.some(t=>t.result==='unresolved')?'pending':'final',report:next,diagnostics};
}
export async function morningReport(root){checkRoot(root);return report(root);}
