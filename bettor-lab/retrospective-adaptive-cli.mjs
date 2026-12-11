import {readFile,writeFile,link,unlink} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {replay} from './retrospective.mjs';
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const root=resolve('bettor-lab/local-retrospective');
const input=JSON.parse(await readFile('.cache/desktop-research/bettor-retro-history.json','utf8'));
const old=JSON.parse(await readFile(join(root,'retro-v1.json'),'utf8'));
if(old.digest!==sha(old.payload)||old.payload.inputDigest!==sha(input))throw Error('original input mismatch');
const payload=replay(input,{adaptive:true,detailed:true});
const envelope={digest:sha(payload),payload};
const target=join(root,'retro-v2.json'),temp=join(root,randomUUID()+'.tmp');
try{await writeFile(temp,JSON.stringify(envelope,null,2),{flag:'wx'});try{await link(temp,target);}catch(e){if(e.code!=='EEXIST')throw e;const prev=JSON.parse(await readFile(target,'utf8'));if(prev.digest!==envelope.digest||sha(prev.payload)!==prev.digest)throw Error('existing adaptive report differs');}}finally{await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
console.log(JSON.stringify({recordedGames:payload.recordedGames,candidateDays:payload.daily.filter(d=>d.candidates>0).length,selections:payload.daily.flatMap(d=>d.results.flatMap(r=>r.selections)).length,summary:payload.summary.map(p=>({profile:p.profile,correct:p.correct,resolved:p.resolved,legs:p.correctLegs+'/'+p.resolvedLegs,unresolved:p.unresolved,abstained:p.abstained,accuracy:p.ticketAccuracy,legAccuracy:p.legAccuracy}))},null,2));
