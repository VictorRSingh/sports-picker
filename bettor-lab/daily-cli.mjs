import {readFile} from 'node:fs/promises';
import {torontoDateTime} from './scheduler.mjs';
import {tick} from './daily-workflow.mjs';
const config=JSON.parse(await readFile(new URL('./pilot-config.json',import.meta.url),'utf8'));
const now=new Date(),day=torontoDateTime(now).day;
const valid=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
if(config.mode!=='simulation-only'||!valid(config.start)||!valid(config.end)||!valid(config.settleThrough)||Date.parse(config.end)-Date.parse(config.start)!==6*86400000||Date.parse(config.settleThrough)-Date.parse(config.end)!==2*86400000)throw Error('invalid seven-day pilot configuration');
if(day<config.start||day>config.settleThrough){console.log(JSON.stringify({state:'outside-pilot',day}));}
else{
 const r=await tick({allowCapture:day<=config.end});
 console.log(JSON.stringify(r));
 if(r.results.some(x=>x.status==='failed'))process.exitCode=1;
}
