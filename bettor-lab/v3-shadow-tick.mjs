import {tickShadow} from './v3-shadow-scheduler.mjs';
if(process.platform!=='linux'||process.getuid()===0)throw Error('run on the OptiPlex as the project owner');
const result=await tickShadow();
console.log(JSON.stringify(result,null,2));
if(result.actions.some(a=>a.status==='failed'))process.exitCode=1;
