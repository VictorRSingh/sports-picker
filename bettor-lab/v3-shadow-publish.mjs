// Publish verified research-only snapshots into a private local preview store.
import {readFile,lstat,mkdir,writeFile,link,unlink} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {digest} from './v3-shadow.mjs';
import {verifyArchive} from './v3-shadow-settlement.mjs';
const root=resolve('bettor-lab/local-shadow');
async function privateDir(dir){
 await mkdir(dir,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});
 const s=await lstat(dir);
 if(!s.isDirectory()||s.uid!==process.getuid()||(s.mode&0o077)!==0)throw Error('private owner directory required');
}
async function checked(path){
 const s=await lstat(path);
 if(!s.isFile()||s.size>32*1024*1024)throw Error('invalid input');
 const e=JSON.parse(await readFile(path,'utf8'));
 if(!e.payload||e.digest!==digest(e.payload))throw Error('invalid digest');
 return e;
}
async function install(dir,name,envelope){
 const dest=join(dir,name),tmp=join(dir,randomUUID()+'.tmp');
 try{
  await writeFile(tmp,JSON.stringify(envelope),{flag:'wx',mode:0o600});
  try{await link(tmp,dest);}catch(e){if(e.code!=='EEXIST')throw e;if((await checked(dest)).digest!==envelope.digest)throw Error('different archive already exists');}
 }finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
const [shadow,report]=process.argv.slice(2);
if(!shadow||process.argv.length>4)throw Error('usage: node bettor-lab/v3-shadow-publish.mjs SHADOW.json [REPORT.json]');
const envelope=await checked(shadow),{archive}=verifyArchive(envelope);
let r=null;
if(report){
 r=await checked(report);const p=r.payload;
 if(p.version!=='v3-shadow-settlement-v1'||p.mode!=='research-only'||p.day!==archive.day||p.archiveDigest!==envelope.digest||p.frozenRows!==archive.rows.length||!Number.isSafeInteger(p.settledRows)||!Number.isSafeInteger(p.unresolvedRows)||p.settledRows<0||p.unresolvedRows<0||p.settledRows+p.unresolvedRows!==p.frozenRows)throw Error('report does not match archive');
}
await privateDir(root);const day=join(root,archive.day);await privateDir(day);
await install(day,'shadow.json',envelope);
if(r){const dir=join(day,'reports');await privateDir(dir);await install(dir,r.digest+'.json',r);}
console.log(JSON.stringify({day:archive.day,archiveDigest:envelope.digest,rows:archive.rows.length,reportPublished:!!r,privateStore:day},null,2));
