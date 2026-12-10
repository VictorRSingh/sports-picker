import {readFile,writeFile,link,unlink} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {replay} from './retrospective.mjs';
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const root=resolve('bettor-lab/local-retrospective');
const input=JSON.parse(await readFile('.cache/desktop-research/bettor-retro-history.json','utf8'));
const original=JSON.parse(await readFile(join(root,'retro-v1.json'),'utf8'));
if(original.digest!==sha(original.payload)||original.payload.inputDigest!==sha(input))throw Error('original archive or input digest mismatch');
const detail=replay(input,{detailed:true});
const aggregate={...detail,daily:detail.daily.map(d=>({...d,results:d.results.map(({reason,rankedCount,distinctGames,selections,...r})=>r)}))};
if(sha(aggregate)!==original.digest)throw Error('detailed replay changed original decisions or summary');
const payload={version:'retro-detail-v1',originalDigest:original.digest,...detail};
const envelope={digest:sha(payload),payload};
const target=join(root,'retro-detail-v1.json'),temp=join(root,randomUUID()+'.tmp');
try{await writeFile(temp,JSON.stringify(envelope,null,2),{flag:'wx'});try{await link(temp,target);}catch(e){if(e.code!=='EEXIST')throw e;const prior=JSON.parse(await readFile(target,'utf8'));if(prior.digest!==envelope.digest||sha(prior.payload)!==prior.digest)throw Error('existing detail archive differs');}}finally{await unlink(temp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
console.log(JSON.stringify({originalMatched:true,days:detail.daily.length,profileDays:detail.daily.flatMap(d=>d.results).length,selections:detail.daily.flatMap(d=>d.results.flatMap(r=>r.selections)).length,abstentionReasons:[...new Set(detail.daily.flatMap(d=>d.results.filter(r=>r.state==='abstained').map(r=>r.reason)))]},null,2));
