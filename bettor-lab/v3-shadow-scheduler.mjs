// Separate, bounded V3 research pilot. No V2 scheduler or ticket changes.
import {lstat,mkdir,readFile,writeFile,link,unlink,rmdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {torontoDateTime} from './scheduler.mjs';
import {digest,freezeShadow} from './v3-shadow.mjs';
import {verifyArchive,prepareRequest,settle} from './v3-shadow-settlement.mjs';
import {acquire} from './transport.mjs';
const START='2026-12-11',END='2026-12-14',SETTLE_END='2026-12-15';
const priorDay=d=>new Date(Date.parse(d+'T00:00:00Z')-86400000).toISOString().slice(0,10);
export function shadowPlan(now){
 const {day,minute}=torontoDateTime(now),actions=[];
 if(day>=START&&day<=END&&minute>=1035&&minute<1050)actions.push({kind:'capture',day});
 if(day>='2026-12-11'&&day<=SETTLE_END&&minute>=405&&minute<420)actions.push({kind:'settle',day:priorDay(day)});
 return actions;
}
async function privateDir(path){
 await mkdir(path,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});
 const s=await lstat(path);if(!s.isDirectory()||s.uid!==process.getuid()||(s.mode&0o077)!==0)throw Error('private owner directory required');
}
async function read(path){
 try{const s=await lstat(path);if(!s.isFile()||s.size>32*1024*1024||(s.mode&0o077)!==0)throw Error('invalid private file');return JSON.parse(await readFile(path,'utf8'));}
 catch(e){if(e.code==='ENOENT')return null;throw e;}
}
async function save(path,payload){
 const tmp=path+'.'+randomUUID()+'.tmp';
 try{await writeFile(tmp,JSON.stringify(payload),{flag:'wx',mode:0o600});await link(tmp,path);}
 finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
const wrap=payload=>({digest:digest(payload),payload});
const inWindow=(action,now)=>shadowPlan(now).some(a=>a.kind===action.kind&&a.day===action.day);
export async function tickShadow({root=resolve('bettor-lab/local-shadow'),clock=()=>new Date(),collect=acquire}={}){
 const now=clock(),actions=shadowPlan(now);
 if(!actions.length)return {state:'outside-window',actions:[]};
 await privateDir(root);
 const lock=join(root,'.tick-lock');
 try{await mkdir(lock,{mode:0o700});}catch(e){if(e.code==='EEXIST')return {state:'locked',actions:[]};throw e;}
 const results=[];
 try{
  for(const action of actions){
   const dir=join(root,action.day);await privateDir(dir);
   const state=join(dir,'workflow');await privateDir(state);
   const attempt=join(state,action.kind+'.attempt.json'),receipt=join(state,action.kind+'.receipt.json');
   const existing=await read(join(dir,'shadow.json'));
   if(action.kind==='capture'&&existing){verifyArchive(existing);results.push({action,status:'already-frozen'});continue;}
   if(action.kind==='settle'&&!existing){results.push({action,status:'no-archive'});continue;}
   if(await read(attempt)){results.push({action,status:'already-attempted'});continue;}
   if(!inWindow(action,clock())){results.push({action,status:'window-expired'});continue;}
   let plan;
   if(action.kind==='settle'){
    plan=prepareRequest(existing,clock().toISOString());
    if(!plan.request.events.length){results.push({action,status:'not-due'});continue;}
   }
   await save(attempt,{action,startedAt:clock().toISOString()});
   let result;
   try{
    if(action.kind==='capture'){
     const source=await collect('sources'),end=clock();
     await save(join(state,'source.json'),wrap(source));
     if(!inWindow(action,end))throw Error('capture window expired; no late freeze');
     const frozen=freezeShadow(source,end.toISOString());
     if(frozen.day!==action.day||!frozen.rows.length)throw Error('no eligible fresh research observations');
     const envelope=wrap(frozen);verifyArchive(envelope);await save(join(dir,'shadow.json'),envelope);
     result={status:'ok',rows:frozen.rows.length,archiveDigest:envelope.digest};
    }else{
     await save(join(state,'request.json'),plan.request);
     const batch=await collect('results',plan.request);
     await save(join(state,'results.json'),batch);
     const report=settle(existing,[batch],clock().toISOString()),envelope=wrap(report);
     const reports=join(dir,'reports');await privateDir(reports);await save(join(reports,envelope.digest+'.json'),envelope);
     result={status:'ok',settledRows:report.settledRows,unresolvedRows:report.unresolvedRows,finalEvents:report.finalEvents,reportDigest:envelope.digest};
    }
   }catch(e){result={status:'failed',reason:String(e.message).slice(0,300)};}
   await save(receipt,{...result,finishedAt:clock().toISOString()});
   results.push({action,...result});
  }
  return {state:'ok',actions:results};
 }finally{await rmdir(lock);}
}
