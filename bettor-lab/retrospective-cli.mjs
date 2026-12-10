import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {replay} from './retrospective.mjs';
const path=resolve(process.argv[2]||'.cache/desktop-research/bettor-retro-history.json');
const result=replay(JSON.parse(await readFile(path,'utf8')));
const root=resolve('bettor-lab/local-retrospective');await mkdir(root,{recursive:true});
const envelope={digest:createHash('sha256').update(JSON.stringify(result)).digest('hex'),payload:result};
const output=join(root,'retro-v1.json');
try{await writeFile(output,JSON.stringify(envelope,null,2),{flag:'wx'});}
catch(e){if(e.code!=='EEXIST')throw e;const old=JSON.parse(await readFile(output,'utf8'));if(old.digest!==envelope.digest||JSON.stringify(old.payload)!==JSON.stringify(result))throw Error('Different report already exists; preserve original protocol result.');}
console.log(JSON.stringify({recordedDays:result.recordedDays,recordedGames:result.recordedGames,candidateDays:result.daily.filter(d=>d.candidates>0).length,summary:result.summary},null,2));
