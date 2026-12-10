import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const cli=fileURLToPath(new URL('./cli.mjs',import.meta.url));
test('daily capture locked, settle locked, digest verified',()=>{
 const root=mkdtempSync(join(tmpdir(),'bettor-lab-test-'));
 try{
  const store=join(root,'store'), input=join(root,'input.json'), obs=join(root,'obs.json');
  const asOf=new Date().toISOString();
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(asOf));
  writeFileSync(input,JSON.stringify({asOf,sourceId:'synthetic-test',candidates:[]}));
  writeFileSync(obs,'[]');
  const run=(...args)=>spawnSync(process.execPath,[cli,...args],{encoding:'utf8',env:{...process.env,BETTOR_LAB_STORE:store}});
  assert.equal(run('capture',input).status,0);
  assert.equal(run('capture',input).status,1);
  assert.equal(run('settle',day,obs).status,0);
  assert.equal(run('settle',day,obs).status,1);
  const report=JSON.parse(run('report').stdout);assert.equal(report.days,1);assert.ok(report.profiles.every(p=>p.noBets===1));
  const file=join(store,day,'capture.json'), envelope=JSON.parse(readFileSync(file,'utf8'));envelope.payload.run.sourceId='altered';
  writeFileSync(file,JSON.stringify(envelope));assert.match(run('report').stderr,/digest mismatch/);
 }finally{rmSync(root,{recursive:true,force:true});}
});
