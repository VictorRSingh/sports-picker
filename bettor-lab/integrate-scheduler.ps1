$ErrorActionPreference='Stop'
Set-Location 'E:\Coding apps\sports-picker'
function Edit-Exact($rel,$old,$new){
 $p=Join-Path (Get-Location) $rel
 $s=[IO.File]::ReadAllText($p)
 if(!$s.Contains($old)){throw "Missing anchor: $rel :: $old"}
 [IO.File]::WriteAllText($p,$s.Replace($old,$new))
}
Edit-Exact 'bettor-lab/scheduler.mjs' "  add('collect', collectionAt);" "  if(minute<freezeAt)add('collect', collectionAt);"
Edit-Exact 'bettor-lab/scheduler.mjs' "  add('freeze', freezeAt);" "  if(minute===freezeAt)add('freeze', freezeAt);"
Edit-Exact 'bettor-lab/scheduler.mjs' "  const token=await store.acquire(task.id);" '  const inWindow=()=>{if(task.action==="settle")return true;const local=torontoDateTime(now()),start=parseClock(cfg.collection),end=parseClock(cfg.freeze);return local.day===task.day&&(task.action==="collect"?local.minute>=start&&local.minute<end:local.minute===end);};
  const token=await store.acquire(task.id);'
Edit-Exact 'bettor-lab/scheduler.mjs' "if(task.action==='collect' && torontoDateTime(now()).day!==task.day)" "if(!inWindow())"
Edit-Exact 'bettor-lab/scheduler.mjs' "        await rateLimit(task.action,task);" '        if(!inWindow())return {status:"missed",id:task.id,reason:"scheduled window expired"};
        await rateLimit(task.action,task);
        if(!inWindow())return {status:"missed",id:task.id,reason:"scheduled window expired"};'
Edit-Exact 'bettor-lab/scheduler.mjs' "if(task.action==='collect'&&torontoDateTime(now()).day!==task.day)" "if(!inWindow())"
Edit-Exact 'bettor-lab/scheduler.test.mjs' "map(x=>x.action),['collect','freeze']);" "map(x=>x.action),['freeze']);"
Edit-Exact 'bettor-lab/scheduler.test.mjs' "map(x=>x.action),['collect','freeze','settle']);" "map(x=>x.action),['settle']);"
Add-Content -Path bettor-lab/scheduler.test.mjs -Encoding UTF8 -Value @'

test('late freeze and retries beyond morning window never invoke operations',async()=>{
 const store={acquire:async()=> 'lease',release:async()=>{},isComplete:async()=>false,getAttempt:async()=>null,setAttempt:async()=>{},complete:async()=>{}};
 let calls=0;
 const task={id:'2026-01-15:freeze',day:'2026-01-15',action:'freeze'};
 const deps={store,operations:{freeze:async()=>{calls++;throw Error('must not execute');}},now:()=>Date.parse('2026-01-15T12:31:00Z')};
 assert.equal((await runAction(task,deps)).status,'missed');assert.equal(calls,0);
});
'@
Write-Output 'Scheduler late-run guards patched.'
node --test bettor-lab/scheduler.test.mjs
exit $LASTEXITCODE
