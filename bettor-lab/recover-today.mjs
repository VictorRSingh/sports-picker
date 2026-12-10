// Operator-requested late paper run. Separate archive; never reconstruct a morning freeze.
import {resolve,join} from 'node:path';
import {mkdir,readFile,writeFile,link,unlink,stat} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {torontoDateTime} from './scheduler.mjs';
import {buildFreshSnapshot} from './fresh-source.mjs';
import {simulate} from './engine.mjs';
import {capture} from './ledger.mjs';
import {providerRequest} from './provider-results.mjs';
import {morningRoot} from './morning-run.mjs';

const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const [input,coversPath,validationPath]=process.argv.slice(2);
if(!input||!coversPath||!validationPath||process.argv.length!==5)throw Error('usage: node bettor-lab/recover-today.mjs CAPTURE.json COVERS.json VALIDATION.json');
const shaBytes=x=>createHash('sha256').update(x).digest('hex');
const config=await read(new URL('./pilot-config.json',import.meta.url));
const asOf=new Date().toISOString(),local=torontoDateTime(asOf),day=local.day;
if(config.mode!=='simulation-only'||day<config.start||day>config.end||local.minute<=450)throw Error('not a late recovery within the simulation pilot');
const state=resolve('bettor-lab/local-workflow',day);
for(const name of ['collect','freeze']){
 const receipt=await read(join(state,name+'.receipt.json'));
 if(receipt.status!=='failed')throw Error('recovery requires both original failed receipts');
}
const active=join(morningRoot(),day,'capture.json');
try{await stat(active);throw Error('original morning capture already exists');}catch(e){if(e.code!=='ENOENT')throw e;}
if((await stat(input)).size>32*1024*1024)throw Error('capture too large');
for(const file of [coversPath,validationPath])if((await stat(file)).size>32*1024*1024)throw Error('Covers evidence too large');
const sourceRaw=await readFile(input),coversRaw=await readFile(coversPath),validationRaw=await readFile(validationPath);
const source=JSON.parse(sourceRaw),covers=JSON.parse(coversRaw),validation=JSON.parse(validationRaw);
const nowMs=Date.parse(asOf),fresh=t=>Number.isFinite(Date.parse(t))&&Date.parse(t)<=nowMs&&nowMs-Date.parse(t)<=3600000;
if(validation.day!==day||covers.day!==day||!fresh(validation.asOf)||validation.sourceCaptureFresh!==true||validation.sourceSha256!==shaBytes(sourceRaw)||validation.coversSha256!==shaBytes(coversRaw)||!Array.isArray(validation.lines))throw Error('missing, stale or mismatched Covers validation');
const metricNames={pts:'points',reb:'rebounds',ast:'assists',fg3m:'threes',stl:'steals',blk:'blocks'};
const key=(event,player,metric,line)=>JSON.stringify([String(event),player,metric,Number(line)]);
const references=new Map(),ambiguous=new Set();
for(const row of validation.lines){
 if(!metricNames[row.metric]||!Number.isFinite(row.line)||row.line<0||row.line%1!==.5||!fresh(row.coversUpdatedAt)||!fresh(row.coversFetchedAt)||Date.parse(row.coversUpdatedAt)>Date.parse(row.coversFetchedAt)||row.coversBookCount<3||row.coversBookCount<=row.coversTotalBooks/2||!Array.isArray(row.propLinePairedBooks)||new Set(row.propLinePairedBooks).size<3)continue;
 const k=key(row.eventId,row.playerId,metricNames[row.metric],row.line);
 if(references.has(k))ambiguous.add(k);else references.set(k,row);
}
for(const k of ambiguous)references.delete(k);
if(!references.size)throw Error('no current cross-source consensus lines');
const snapshot=buildFreshSnapshot(source,asOf,{cohort:'morning-v1',strategyVersion:'morning-strategies-v2',linePolicy:'reference-main-line-v1'});
if(!Object.values(snapshot.diagnostics.feedFreshness).every(Boolean))throw Error('missing or stale feeds');
snapshot.candidates=snapshot.candidates.filter(c=>Date.parse(c.startsAt)-Date.parse(asOf)>=7200000);
const beforeCovers=snapshot.candidates.length;
snapshot.candidates=snapshot.candidates.flatMap(c=>{
 const row=references.get(key(c.eventId,c.playerId,c.metric,c.line));
 if(!row||!row.propLinePairedBooks.includes(c.book))return [];
 return [{...c,evidence:{...c.evidence,coversReference:row}}];
});
snapshot.diagnostics.covers={verifiedReferenceLines:references.size,before:beforeCovers,after:snapshot.candidates.length,excluded:beforeCovers-snapshot.candidates.length,policy:'require Covers and existing PropLine main-line agreement'};
snapshot.recovery={kind:'late-paper-run',scheduledFreeze:'07:30 America/Toronto',asOf,excludedFromMorningCohortResults:true,coversSha256:shaBytes(coversRaw),validationSha256:shaBytes(validationRaw)};
const run=simulate(snapshot);providerRequest(run);
const root=resolve(morningRoot(),'recovery'),dir=join(root,day);
await mkdir(dir,{recursive:true,mode:0o700});
const sourcePath=join(dir,'source.json'),tmp=join(dir,randomUUID()+'.tmp');
try{
 await writeFile(tmp,JSON.stringify({digest:sha(source),payload:source}),{flag:'wx',mode:0o600});
 try{await link(tmp,sourcePath);}catch(e){
  if(e.code!=='EEXIST')throw e;
  const prior=await read(sourcePath);
  if(prior.digest!==sha(prior.payload)||prior.digest!==sha(source))throw Error('different recovery source already archived');
 }
}finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
for(const [name,raw] of [['covers.json',coversRaw],['covers-validation.json',validationRaw]]){
 const file=join(dir,name),tmp=join(dir,randomUUID()+'.tmp');
 try{
  await writeFile(tmp,raw,{flag:'wx',mode:0o600});
  try{await link(tmp,file);}catch(e){if(e.code!=='EEXIST')throw e;if(shaBytes(await readFile(file))!==shaBytes(raw))throw Error('different Covers evidence already archived');}
 }finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
await capture(root,day,snapshot,run);
console.log(JSON.stringify({day,asOf,archive:dir,mode:'simulation-only',eligible:run.eligibleCount,diagnostics:snapshot.diagnostics,tickets:run.tickets.map(t=>({profile:t.profile,state:t.state,reason:t.reason,legCount:t.legs.length}))},null,2));
