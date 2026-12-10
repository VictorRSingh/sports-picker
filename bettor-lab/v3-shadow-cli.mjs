import {readFile,writeFile,stat,lstat,link,unlink} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {digest,freezeShadow,evaluateShadow} from './v3-shadow.mjs';
async function read(file,max=32*1024*1024){
 const s=await lstat(file);if(!s.isFile()||s.size>max)throw Error('invalid input file');
 return JSON.parse(await readFile(file,'utf8'));
}
async function store(file,payload){
 const dir=dirname(resolve(file)),s=await lstat(dir);
 if(!s.isDirectory()||s.uid!==process.getuid()||(s.mode&0o077)!==0)throw Error('private output directory required');
 const tmp=join(dir,randomUUID()+'.tmp');
 try{await writeFile(tmp,JSON.stringify({digest:digest(payload),payload}),{flag:'wx',mode:0o600});await link(tmp,file);}
 finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
const [mode,input,output,results]=process.argv.slice(2);
if(!input||!output||!['freeze','evaluate'].includes(mode)||(mode==='freeze'&&results)||(mode==='evaluate'&&!results))throw Error('usage: node v3-shadow-cli.mjs freeze CAPTURE.json OUTPUT.json | evaluate SHADOW.json OUTPUT.json PROVIDER_RESULTS.json');
if(mode==='freeze'){
 const source=await read(input),frozen=freezeShadow(source,new Date().toISOString());
 if(!frozen.rows.length){console.log(JSON.stringify(frozen.diagnostics,null,2));throw Error('no eligible fresh pregame research observations');}
 await store(output,frozen);
 console.log(JSON.stringify({day:frozen.day,frozenAt:frozen.frozenAt,rows:frozen.rows.length,players:new Set(frozen.rows.map(r=>JSON.stringify([r.eventId,r.playerId]))).size,workloadVariantActive:frozen.rows.filter(r=>r.active).length,recentLineupStatus:frozen.rows.filter(r=>r.lineup.recency==='recent-status').length,olderProvisionalLineupStatus:frozen.rows.filter(r=>r.lineup.recency==='older-status-provisional').length,reportedConfirmedLineup:frozen.rows.filter(r=>r.lineup.evidenceClass==='provider-reported-confirmed').length,diagnostics:frozen.diagnostics,reportedTeammateOut:frozen.rows.filter(r=>r.injuries.teammates.some(t=>t.status==='out')).length,scope:frozen.scope},null,2));
}else{
 const envelope=await read(input);
 if(envelope.digest!==digest(envelope.payload))throw Error('archive digest mismatch');
 const r=await read(results);
 if(Date.parse(r.observedAt)>Date.now())throw Error('future result capture');
 const report=evaluateShadow(envelope.payload,r);await store(output,report);
 console.log(JSON.stringify(report,null,2));
}
