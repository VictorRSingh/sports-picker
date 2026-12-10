// Explicit pregame replacement of an invalid paper baseline; retain audit files.
import {join} from 'node:path';
import {mkdir,rename,readFile,stat,writeFile,unlink} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {morningRoot,morningCapture,morningReport} from './morning-run.mjs';
import {revisedRoot} from './revised-settlement.mjs';
import {readSettlements} from './ledger.mjs';
import {torontoDateTime} from './scheduler.mjs';
const root=morningRoot(),day=torontoDateTime(new Date()).day;
const active=join(root,day),revised=join(revisedRoot(root),day),retired=join(root,'retired'),backup=join(retired,day);
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const old=await morningCapture(root,day),next=await morningCapture(revisedRoot(root),day);
if(next.snapshot.linePolicy!=='reference-main-line-v1'||Date.parse(next.run.asOf)<=Date.parse(old.run.asOf))throw Error('revision not eligible for replacement');
if([...old.run.tickets,...next.run.tickets].flatMap(t=>t.legs).some(l=>Date.parse(l.startsAt)<=Date.now()))throw Error('cannot replace after scheduled start');
if((await readSettlements(root,day)).length||(await readSettlements(revisedRoot(root),day)).length)throw Error('cannot replace settled decisions');
const source=JSON.parse(await readFile(join(revised,'source.json'),'utf8'));
if(source.digest!==hash(source.payload)||source.payload.originalRunDigest!==hash(old.run))throw Error('revision provenance mismatch');
await mkdir(retired,{recursive:true,mode:0o700});
try{await stat(backup);throw Error('retired archive already exists');}catch(e){if(e.code!=='ENOENT')throw e;}
const marker=join(revised,'promotion.json');
await writeFile(marker,JSON.stringify({day,reason:'operator retired pre-filter baseline before tipoff',promotedAt:new Date().toISOString(),retiredRunDigest:hash(old.run),activeRunDigest:hash(next.run)},null,2),{flag:'wx'});
await rename(active,backup);
let moved=false;
try{
 await rename(revised,active);moved=true;
 const check=await morningCapture(root,day),report=await morningReport(root);
 if(hash(check.run)!==hash(next.run)||report.daysIncluded.filter(d=>d.day===day).length!==1)throw Error('active record verification failed');
 console.log(JSON.stringify({day,activeTickets:check.run.tickets.filter(t=>t.state==='virtual-ticket').length,activeAsOf:check.run.asOf,retiredTickets:old.run.tickets.filter(t=>t.state==='virtual-ticket').length,reportDays:report.days,retiredPath:backup}));
}catch(e){
 if(moved)await rename(active,revised);
 await rename(backup,active);await unlink(marker);throw e;
}
