import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,writeFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const exec=promisify(execFile),base=fileURLToPath(new URL('.',import.meta.url));
const host='optiplex', opts=['-o','BatchMode=yes','-o','ConnectTimeout=8'];
async function command(exe,args){return exec(exe,args,{timeout:125000,maxBuffer:1024*1024,windowsHide:true});}
export async function acquire(kind,request){
 if(!['sources','results'].includes(kind))throw Error('unsupported acquisition');
 if(kind==='results'&&(!Array.isArray(request?.events)||request.events.length>16))throw Error('invalid result request');
 if(process.platform==='linux'){
  const local=await mkdtemp(join(tmpdir(),'bl-local-'));
  const script=kind==='sources'?'capture_sources.py':'collect_provider_results.py';
  const output=kind==='sources'?'capture.json':'results.json';
  try{
   if(kind==='results')await writeFile(join(local,'request.json'),JSON.stringify(request),{flag:'wx',mode:0o600});
   const cwd=fileURLToPath(new URL('../data-foundation/',import.meta.url));
   await exec('python3',[join(base,script),local],{cwd,env:{...process.env,PYTHONPATH:cwd},timeout:110000,maxBuffer:1024*1024});
   const p=join(local,output);
   if((await stat(p)).size>32*1024*1024)throw Error('capture too large');
   return JSON.parse(await readFile(p,'utf8'));
  }finally{await rm(local,{recursive:true,force:true});}
 }
 const tag='bl-'+randomUUID().replaceAll('-',''),remote='/tmp/'+tag;
 const local=await mkdtemp(join(tmpdir(),'bl-transport-'));
 const script=kind==='sources'?'capture_sources.py':'collect_provider_results.py';
 const output=kind==='sources'?'capture.json':'results.json';
 let created=false;
 try{
  await command('ssh',[...opts,host,'umask 077; mkdir '+remote]);created=true;
  await command('scp',['-q',...opts,join(base,script),host+':'+remote+'/'+script]);
  if(kind==='results'){
   const p=join(local,'request.json');await writeFile(p,JSON.stringify(request),{flag:'wx'});
   await command('scp',['-q',...opts,p,host+':'+remote+'/request.json']);
  }
  await command('ssh',[...opts,host,'cd ~/Apps/sports-picker/data-foundation && PYTHONPATH=. timeout 110 python3 '+remote+'/'+script+' '+remote]);
  const p=join(local,output);
  await command('scp',['-q',...opts,host+':'+remote+'/'+output,p]);
  const info=await stat(p);if(info.size>32*1024*1024)throw Error('capture too large');
  return JSON.parse(await readFile(p,'utf8'));
 }finally{
  if(created)await command('ssh',[...opts,host,'rm -f '+remote+'/'+script+' '+remote+'/'+output+' '+remote+'/request.json; rmdir '+remote]).catch(()=>{});
  await rm(local,{recursive:true,force:true});
 }
}
