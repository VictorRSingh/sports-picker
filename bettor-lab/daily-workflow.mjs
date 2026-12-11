import {mkdir,readFile,writeFile,readdir,rm,link,unlink} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {torontoDateTime} from './scheduler.mjs';
import {morningRoot,freezeMorning,morningCapture,settleMorning} from './morning-run.mjs';
import {readSettlements} from './ledger.mjs';
import {providerRequest} from './provider-results.mjs';
import {comparePregame,storePregame} from './pregame-evidence.mjs';
import {acquire} from './transport.mjs';
import {settleRevisedFromOriginal} from './revised-settlement.mjs';
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const read=async p=>{try{return JSON.parse(await readFile(p,'utf8'));}catch(e){if(e.code==='ENOENT')return null;throw e;}};
async function save(file,value){
 const tmp=file+'.'+randomUUID()+'.tmp';try{await writeFile(tmp,JSON.stringify(value),{flag:'wx'});await link(tmp,file);}finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
const minutes=(start,now)=>(Date.parse(start)-now.getTime())/60000;
const daysBetween=(a,b)=>(Date.parse(a)-Date.parse(b))/86400000;
const isDay=d=>/^\d{4}-\d{2}-\d{2}$/.test(d);
const slots=[0,1,2,3];
export async function tick({root=morningRoot(),stateRoot=resolve('bettor-lab/local-workflow'),clock=()=>new Date(),collect=acquire,allowCapture=true}={}){
 const now=clock(),local=torontoDateTime(now),day=local.day,results=[];
 await mkdir(stateRoot,{recursive:true});
 const lock=join(stateRoot,'tick.lock');
 try{await mkdir(lock);}catch(e){if(e.code==='EEXIST')return {state:'locked',day,results};throw e;}
 try{
  const state=join(stateRoot,day);await mkdir(state,{recursive:true});
  async function once(name,fn){
   const started=join(state,name+'.attempt.json'),finished=join(state,name+'.receipt.json');
   if(await read(started))return;
   await save(started,{startedAt:clock().toISOString()});
   let receipt;
   try{receipt={status:'ok',result:await fn()};}catch(e){receipt={status:'failed',reason:String(e.message).slice(0,300)};}
   await save(finished,{...receipt,finishedAt:clock().toISOString()});
   results.push({action:name,...receipt});
  }
  if(allowCapture&&local.minute>=420&&local.minute<440){
   await once('collect',async()=>{
    const source=await collect('sources');
    const end=clock(),endLocal=torontoDateTime(end);
    if(source?.version!==1||source.date!==day||endLocal.day!==day||endLocal.minute>=450||!Number.isFinite(Date.parse(source.generated_at))||Date.parse(source.generated_at)>end.getTime()||end.getTime()-Date.parse(source.generated_at)>3600000)throw Error('collection not current or finished too late');
    await save(join(state,'source.json'),{digest:sha(source),payload:source});
    return {generatedAt:source.generated_at,quoteRows:source.odds?.rows?.length??0};
   });
  }
  if(allowCapture&&local.minute===450){
   await once('freeze',async()=>{
    const source=await read(join(state,'source.json'));
    if(!source||source.digest!==sha(source.payload))throw Error('missing or invalid morning capture');
    const c=await freezeMorning(root,source.payload,clock(),{linePolicy:'reference-main-line-v1'});
    return {eligible:c.run.eligibleCount,tickets:c.run.tickets.filter(t=>t.state==='virtual-ticket').length};
   });
  }
  // Pregame: at most four capture batches/day, one attempt per batch, never rewrite original decisions.
  let todayCapture=null;try{todayCapture=await morningCapture(root,day);}catch(e){if(e.code!=='ENOENT')throw e;}
  if(allowCapture&&todayCapture){
   const events=providerRequest(todayCapture.run).events;
   const covered=new Set();
   for(const slot of slots){
    const r=await read(join(state,'pregame-'+slot+'.receipt.json'));
    if(r?.status==='ok')for(const id of r.result.eventIds)covered.add(id);
   }
   const due=events.filter(e=>!covered.has(e.eventId)&&minutes(e.startsAt,now)<=60&&minutes(e.startsAt,now)>=15);
   const free=[];
   for(const slot of slots)if(!(await read(join(state,'pregame-'+slot+'.attempt.json'))))free.push(slot);
   if(due.length&&free.length){
    await once('pregame-'+free[0],async()=>{
     const source=await collect('sources'),end=clock(),ids=due.map(e=>e.eventId);
     const evidence=comparePregame(todayCapture.run,source,end.toISOString(),ids);
     await storePregame(root,day,evidence);
     return {eventIds:[...new Set(evidence.rows.map(r=>r.eventId))],observedMarkets:evidence.rows.length};
    });
   }
  }
  // Final results: capped evening and following-morning checks, including late games.
  const slot=local.minute>=1380?'night':local.minute>=120&&local.minute<150?'overnight':local.minute>=360&&local.minute<390?'morning-retry':null;
  if(slot){
   for(const [archiveRoot,receiptPrefix,isRecovery] of [[root,'settle-',false],[join(root,'recovery'),'settle-recovery-',true]]){
   let names=[];try{names=await readdir(archiveRoot);}catch(e){if(e.code!=='ENOENT')throw e;}
   for(const d of names.filter(isDay).sort()){
    const age=daysBetween(day,d);if(age<0||age>2||(slot!=='night'&&age===0))continue;
    let captured;try{captured=await morningCapture(archiveRoot,d);}catch(e){if(e.code==='ENOENT')continue;throw e;}
    if(isRecovery&&captured.snapshot.recovery?.kind!=='late-paper-run')throw Error('invalid recovery archive');
    const sync=async()=>{if(isRecovery)return null;try{return await settleRevisedFromOriginal(root,d,clock().toISOString());}catch(e){results.push({action:'revised-settlement-'+d,status:'failed',reason:String(e.message).slice(0,300)});return null;}};
    await sync();
    const latest=(await readSettlements(archiveRoot,d)).at(-1)?.report;
    if(latest&&!latest.tickets.some(t=>t.result==='unresolved'))continue;
    const pendingEvents=new Set((latest?.tickets??captured.run.tickets).flatMap(t=>t.legs??[]).filter(l=>!l.result||l.result==='unresolved').map(l=>l.eventId));
    const events=providerRequest(captured.run).events.filter(e=>pendingEvents.has(e.eventId)&&minutes(e.startsAt,now)<=-120);
    if(!events.length&&pendingEvents.size)continue;
    await once(receiptPrefix+d+'-'+slot,async()=>{
     const provider=events.length?await collect('results',{events}):{version:1,source:'PropLine API',observedAt:clock().toISOString(),events:[],diagnostics:[]};
     const result=await settleMorning(archiveRoot,d,provider,clock().toISOString());
     await sync();
     return {state:result.state,unresolved:result.report.tickets.filter(t=>t.result==='unresolved').length};
    });
   }
   }
  }
  return {state:'ok',day,results};
 }finally{await rm(lock,{recursive:true,force:true});}
}
