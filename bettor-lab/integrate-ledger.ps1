$ErrorActionPreference='Stop'
Set-Location 'E:\Coding apps\sports-picker'
function Edit-Exact($rel,$old,$new){
 $p=Join-Path (Get-Location) $rel
 $s=[IO.File]::ReadAllText($p)
 if(!$s.Contains($old)){throw "Missing anchor: $rel :: $old"}
 [IO.File]::WriteAllText($p,$s.Replace($old,$new))
}
Edit-Exact 'bettor-lab/ledger.mjs' 'import {profiles,summarize}' 'import {profiles,summarize,settle,simulate}'
Edit-Exact 'bettor-lab/ledger.mjs' 'async function archiveDir(root,day){return join(await rootPath(root),checkDay(day));}' 'async function archiveDir(root,day){return join(await rootPath(root),checkDay(day));}
export async function readCapture(root,day){
 const dir=await archiveDir(root,day);
 const c=await readEnvelope(within(dir,join(dir,"capture.json")));
 if(c.day!==day||sha(simulate(c.snapshot))!==sha(c.run))throw Error("capture replay mismatch");
 return c;
}'
Edit-Exact 'bettor-lab/ledger.mjs' 'const payload={day,snapshot,run};' 'if(sha(simulate(snapshot))!==sha(run))throw Error("capture replay mismatch");const payload={day,snapshot,run};'
Edit-Exact 'bettor-lab/ledger.mjs' "if(t.result==='unresolved')pendingByProfile[t.profile]++;else resolvedByProfile[t.profile]++;" "if(t.result==='unresolved')pendingByProfile[t.profile]++;else if(t.result==='win'||t.result==='loss')resolvedByProfile[t.profile]++;"
Edit-Exact 'bettor-lab/ledger.mjs' "const selected=latest??{...capturePayload.run,tickets:capturePayload.run.tickets.map(t=>t.state==='no-bet'?{...t,result:'no-bet',net:0}:{...t,result:'unresolved',net:null})};" 'const selected=latest??settle(capturePayload.run,[]);'
Edit-Exact 'bettor-lab/ledger.test.mjs' 'p.resolvedExposure===2' 'p.resolvedExposure===0'
Edit-Exact 'bettor-lab/cli.test.mjs' "join(store,day+'.capture.json')" "join(store,day,'capture.json')"
Edit-Exact 'src/components/research/WorkspaceNav.tsx' 'export default function WorkspaceNav({showBettorLab=false}:{showBettorLab?:boolean}={}){' 'export default function WorkspaceNav(){'
Edit-Exact 'src/components/research/WorkspaceNav.tsx' '{[...items,...(showBettorLab?[{name:"Bettor Lab",href:"/research-preview/bettor-lab"}]:[])].map(item=>' '{items.map(item=>'
Edit-Exact 'src/app/research-preview/layout.tsx' '<WorkspaceNav showBettorLab={process.env.NODE_ENV==="development"&&process.env.SPORTS_DESKTOP_RESEARCH==="1"}/>' '<WorkspaceNav/>{process.env.NODE_ENV==="development"&&process.env.SPORTS_DESKTOP_RESEARCH==="1"&&<div className="my-2 flex justify-end"><a className="sp-nav-link" href="/research-preview/bettor-lab">Bettor Lab</a></div>}'
Write-Output 'Canonical ledger wired; source layout retains production nav compatibility.'
