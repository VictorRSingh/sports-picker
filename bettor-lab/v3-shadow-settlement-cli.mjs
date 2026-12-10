import {lstat,readFile,writeFile,link,unlink} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {digest} from './v3-shadow.mjs';
import {prepareRequest,settle} from './v3-shadow-settlement.mjs';
async function read(file,max=32*1024*1024){
 const s=await lstat(file);if(!s.isFile()||s.size>max)throw Error('invalid input file');
 return JSON.parse(await readFile(file,'utf8'));
}
async function store(file,payload){
 const dir=dirname(resolve(file)),s=await lstat(dir);
 if(!s.isDirectory()||s.uid!==process.getuid()||(s.mode&0o077)!==0)throw Error('private output directory required');
 const tmp=join(dir,randomUUID()+'.tmp');
 try{await writeFile(tmp,JSON.stringify(payload),{flag:'wx',mode:0o600});await link(tmp,file);}
 finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
const [mode,input,output,...results]=process.argv.slice(2);
if(!input||!output||!['plan','report'].includes(mode)||(mode==='plan'&&results.length)||(mode==='report'&&(!results.length||results.length>16)))throw Error('usage: node v3-shadow-settlement-cli.mjs plan SHADOW.json REQUEST.json | report SHADOW.json REPORT.json RESULTS.json [RESULTS2.json ...]');
const archive=await read(input),now=new Date().toISOString();
if(mode==='plan'){
 const plan=prepareRequest(archive,now);
 console.log(JSON.stringify(plan.summary,null,2));
 if(plan.request.events.length)await store(output,plan.request);
}else{
 const batches=await Promise.all(results.map(p=>read(p,16*1024*1024)));
 const report=settle(archive,batches,now);await store(output,{digest:digest(report),payload:report});
 console.log(JSON.stringify(report,null,2));
}
