// Explicit operator-requested paper-only revision; never overwrite the morning cohort.
import {resolve,join} from 'node:path';
import {mkdir,readFile,writeFile,link,unlink} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';
import {acquire} from './transport.mjs';
import {morningRoot,morningCapture} from './morning-run.mjs';
import {buildFreshSnapshot} from './fresh-source.mjs';
import {simulate} from './engine.mjs';
import {capture} from './ledger.mjs';
import {providerRequest} from './provider-results.mjs';
import {torontoDateTime} from './scheduler.mjs';
import {revisedRoot} from './revised-settlement.mjs';
const root=revisedRoot(morningRoot()),now=new Date(),day=torontoDateTime(now).day;
const original=await morningCapture(morningRoot(),day);
const dir=join(root,day);await mkdir(dir,{recursive:true,mode:0o700});
const file=join(dir,'capture.json');
try{await readFile(file);throw Error('revision already exists');}catch(e){if(e.code!=='ENOENT')throw e;}
const source=await acquire('sources');
const stamp=new Date().toISOString();
if(torontoDateTime(stamp).day!==day)throw Error('day changed');
const snapshot=buildFreshSnapshot(source,stamp,{cohort:'morning-v1',strategyVersion:'morning-strategies-v2',linePolicy:'reference-main-line-v1'});
if(!Object.values(snapshot.diagnostics.feedFreshness).every(Boolean))throw Error('stale feeds');
snapshot.candidates=snapshot.candidates.filter(c=>Date.parse(c.startsAt)-Date.parse(stamp)>=7200000);
const run=simulate(snapshot);providerRequest(run);
if(!run.eligibleCount)throw Error('no fresh eligible candidates');
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const payload={originalRunDigest:sha(original.run),source,scope:'operator requested pregame revision; separate paper cohort'};
const tmp=join(dir,randomUUID()+'.tmp');
try{await writeFile(tmp,JSON.stringify({digest:sha(payload),payload}),{flag:'wx',mode:0o600});await link(tmp,join(dir,'source.json'));}finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
await capture(root,day,snapshot,run);
console.log(JSON.stringify({day,asOf:stamp,eligible:run.eligibleCount,diagnostics:snapshot.diagnostics,tickets:run.tickets.map(t=>({profile:t.profile,state:t.state,reason:t.reason,combinedOdds:t.combinedOdds,legs:t.legs.map(l=>({player:l.playerName,metric:l.metric,side:l.side,line:l.line,book:l.book,odds:l.odds,main:l.evidence.mainLine}))}))},null,2));
