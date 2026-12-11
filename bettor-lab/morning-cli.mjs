import {readFile} from 'node:fs/promises';
import {morningRoot,freezeMorning,morningCapture,settleMorning,morningReport} from './morning-run.mjs';
import {providerRequest} from './provider-results.mjs';
const [action,arg,extra]=process.argv.slice(2),root=morningRoot();
const read=async p=>JSON.parse(await readFile(p,'utf8'));
try{
 let result;
 if(action==='freeze')result=await freezeMorning(root,await read(arg||'.cache/desktop-research/bettor-source.json'));
 else if(action==='request')result=providerRequest((await morningCapture(root,arg)).run);
 else if(action==='settle')result=await settleMorning(root,arg,await read(extra));
 else if(action==='report')result=await morningReport(root);
 else throw Error('usage: node bettor-lab/morning-cli.mjs freeze CAPTURE.json | request YYYY-MM-DD | settle YYYY-MM-DD RESULTS.json | report');
 console.log(JSON.stringify(result,null,2));
}catch(e){console.error(e.message);process.exitCode=1;}
