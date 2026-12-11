import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,link,unlink,readdir} from 'node:fs/promises';
import {isAbsolute,resolve,relative,join,basename,dirname} from 'node:path';
import {profiles,summarize,settle,simulate} from './engine.mjs';

const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const json=x=>JSON.stringify(x,null,2)+'\n';
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
function checkDay(day){if(typeof day!=='string'||!dayPattern.test(day)||new Date(`${day}T00:00:00Z`).toISOString().slice(0,10)!==day)throw Error('invalid day');return day;}
function safeId(x,label='id'){if(typeof x!=='string'||!x||x.length>150||x==='.'||x==='..'||/[\\/\0]/.test(x)||x.includes('..'))throw Error(`unsafe ${label}`);return x;}
async function rootPath(root){if(typeof root!=='string'||!root.trim())throw Error('archive root required');const p=resolve(root);if(!isAbsolute(p))throw Error('archive root must be absolute');await mkdir(p,{recursive:true});return p;}
function within(root,p){const rel=relative(root,p);if(!rel||rel==='.'||rel.startsWith('..')||isAbsolute(rel))throw Error('unsafe archive path');return p;}
async function readEnvelope(file){const e=JSON.parse(await readFile(file,'utf8'));if(!e||e.digest!==sha(e.payload))throw Error('archive digest mismatch');return e.payload;}
// Publish a fully written same-directory temp file with an exclusive hard link.
async function exclusiveAtomic(file,payload){const tmp=join(dirname(file),`.${basename(file)}.${randomUUID()}.tmp`);try{await writeFile(tmp,json(payload),{flag:'wx'});await link(tmp,file);}finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}}
async function archiveDir(root,day){return join(await rootPath(root),checkDay(day));}
export async function readCapture(root,day){
 const dir=await archiveDir(root,day);
 const c=await readEnvelope(within(dir,join(dir,"capture.json")));
 if(c.day!==day||sha(simulate(c.snapshot))!==sha(c.run))throw Error("capture replay mismatch");
 return c;
}

/** Store the engine's unchanged capture envelope. Repeating a day always fails. */
export async function capture(root,day,snapshot,run){
 const dir=await archiveDir(root,day);await mkdir(dir,{recursive:true});const file=within(dir,join(dir,'capture.json'));
 if(!snapshot||!run||run.mode!=='simulation-only'||!Array.isArray(run.tickets))throw Error('invalid capture adapter input');
 if(sha(simulate(snapshot))!==sha(run))throw Error("capture replay mismatch");const payload={day,snapshot,run};await exclusiveAtomic(file,{digest:sha(payload),payload});return payload;
}

/** Append a full report revision. Each revision links to the prior digest. */
export async function appendSettlement(root,day,report){
 const dir=await archiveDir(root,day);await mkdir(dir,{recursive:true});const captureFile=within(dir,join(dir,'capture.json'));
 const captured=await readEnvelope(captureFile);if(report?.mode!=='simulation-only'||report.runDigest!==sha(captured.run)||!Array.isArray(report.tickets))throw Error('settlement capture mismatch');
 const journal=within(dir,join(dir,'settlements'));await mkdir(journal,{recursive:true});const files=(await readdir(journal)).filter(x=>/^\d{6}\.json$/.test(x)).sort();
 let previous=null,revision=0;if(files.length){const last=JSON.parse(await readFile(join(journal,files.at(-1)),'utf8'));if(last.digest!==sha(last.payload))throw Error('settlement journal integrity failure');previous=last.digest;revision=last.payload.revision;if(last.payload.reportDigest===sha(report))throw Error('duplicate settlement revision');}
 const payload={day,revision:revision+1,previousDigest:previous,reportDigest:sha(report),report};
 const filename=`${String(payload.revision).padStart(6,'0')}.json`,digest=sha(payload);await exclusiveAtomic(within(journal,join(journal,filename)),{digest,payload});return {...payload,digest};
}

export async function readSettlements(root,day){
 const dir=await archiveDir(root,day),journal=within(dir,join(dir,'settlements'));let files;try{files=(await readdir(journal)).filter(x=>/^\d{6}\.json$/.test(x)).sort();}catch(e){if(e.code==='ENOENT')return [];throw e;}
 const entries=[];let prior=null;
 for(let i=0;i<files.length;i++){const p=JSON.parse(await readFile(join(journal,files[i]),'utf8'));if(p.digest!==sha(p.payload))throw Error('settlement journal integrity failure');const x=p.payload;if(x.revision!==i+1||x.previousDigest!==prior||x.reportDigest!==sha(x.report)||files[i]!==`${String(i+1).padStart(6,'0')}.json`)throw Error('settlement journal chain failure');entries.push(x);prior=p.digest;}
 return entries;
}

/** Deterministic day-sorted profile report; stake is always one virtual unit per ticket. */
export async function report(root){
 const base=await rootPath(root);let names;try{names=await readdir(base);}catch(e){if(e.code==='ENOENT')names=[];else throw e;}
 const days=names.filter(x=>dayPattern.test(x)).sort(),reports=[],pendingByProfile=Object.fromEntries(profiles.map(p=>[p.id,0])),resolvedByProfile=Object.fromEntries(profiles.map(p=>[p.id,0]));
 for(const day of days){const dir=within(base,join(base,day));let capturePayload;try{capturePayload=await readEnvelope(within(dir,join(dir,'capture.json')));}catch(e){if(e.code==='ENOENT')continue;throw e;}
  const entries=await readSettlements(base,day);const latest=entries.at(-1)?.report;
  const selected=latest??settle(capturePayload.run,[]);
  if(latest&&latest.runDigest!==sha(capturePayload.run))throw Error('settlement capture mismatch');reports.push({day,report:selected,revisions:entries.length});
  for(const t of selected.tickets){if(t.result==='unresolved')pendingByProfile[t.profile]++;else if(t.result==='win'||t.result==='loss')resolvedByProfile[t.profile]++;}
 }
 const chronological=reports.flatMap(x=>[x.report]);const profilesReport=summarize(chronological).map(p=>({...p,pendingExposure:pendingByProfile[p.profile],resolvedExposure:resolvedByProfile[p.profile],virtualUnitStake:1}));
 return {mode:'simulation-only',days:reports.length,profiles:profilesReport,daysIncluded:reports.map(x=>({day:x.day,revisions:x.revisions}))};
}
