import {join,resolve} from 'node:path';
import {readdir,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {morningCapture,settleMorning} from './morning-run.mjs';
export const revisedRoot=root=>resolve(root,'revised');
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
// Reuse full event results already fetched for original tickets; no extra provider calls.
export async function settleRevisedFromOriginal(root,day,now){
 const revised=revisedRoot(root);
 try{await morningCapture(revised,day);}catch(e){if(e.code==='ENOENT')return null;throw e;}
 const dir=join(root,day,'provider-evidence');
 let names;try{names=await readdir(dir);}catch(e){if(e.code==='ENOENT')return null;throw e;}
 const results=[];
 for(const name of names.filter(x=>/^[a-f0-9]{64}\.json$/.test(x))){
  const envelope=JSON.parse(await readFile(join(dir,name),'utf8'));
  if(envelope.digest!==hash(envelope.payload)||name!==envelope.digest+'.json')throw Error('original provider evidence digest mismatch');
  results.push(envelope.payload);
 }
 results.sort((a,b)=>Date.parse(a.observedAt)-Date.parse(b.observedAt));
 let last=null;
 for(const result of results)last=await settleMorning(revised,day,result,now);
 return last;
}
