$ErrorActionPreference='Stop'
Set-Location 'E:\Coding apps\sports-picker'
function Edit-Exact($rel,$old,$new){
 $p=Join-Path (Get-Location) $rel
 $s=[IO.File]::ReadAllText($p)
 if(!$s.Contains($old)){throw "Missing anchor: $rel :: $old"}
 [IO.File]::WriteAllText($p,$s.Replace($old,$new))
}
Add-Content -Path 'bettor-lab/.gitignore' -Value 'local-morning-runs/'
Edit-Exact 'src/app/research-preview/bettor-lab/page.tsx' 'async function loadArchive():Promise<DashboardData>{' 'async function loadArchive(cohort:"strict"|"morning-v1"):Promise<DashboardData>{'
Edit-Exact 'src/app/research-preview/bettor-lab/page.tsx' ' const dir=resolve(process.env.BETTOR_LAB_STORE||join(process.cwd(),"bettor-lab","local-runs"));' ' const strict=resolve(process.env.BETTOR_LAB_STORE||join(process.cwd(),"bettor-lab","local-runs"));
 const morning=resolve(process.env.BETTOR_LAB_MORNING_STORE||join(process.cwd(),"bettor-lab","local-morning-runs"));
 if(strict===morning)throw Error("Cohort archives must be separate.");
 const dir=cohort==="morning-v1"?morning:strict;'
Edit-Exact 'src/app/research-preview/bettor-lab/page.tsx' 'capture.run.version!=="bl1-v1"||' 'capture.run.version!=="bl1-v1"||(capture.run.cohort??"strict")!==cohort||'
Edit-Exact 'src/app/research-preview/bettor-lab/page.tsx' 'export default async function BettorLabPage(){' 'export default async function BettorLabPage({searchParams}:{searchParams:Promise<{cohort?:string}>}){'
Edit-Exact 'src/app/research-preview/bettor-lab/page.tsx' ' let data=empty;try{data=await loadArchive();}' ' const cohort=(await searchParams).cohort==="strict"?"strict":"morning-v1";
 let data=empty;try{data=await loadArchive(cohort);}'
Edit-Exact 'src/app/research-preview/bettor-lab/page.tsx' 'return <BettorLabDashboard data={data}/>;' 'return <><nav className="mb-4 flex gap-3 text-sm" aria-label="Experiment cohorts"><a className="sp-nav-link" aria-current={cohort==="morning-v1"?"page":undefined} href="?cohort=morning">Morning experiment</a><a className="sp-nav-link" aria-current={cohort==="strict"?"page":undefined} href="?cohort=strict">Strict experiment</a></nav><p className="mb-4 text-xs text-slate-400">{cohort==="morning-v1"?"Provisional morning cohort: expected lineups and provider-final results; actual tipoff not independently verified.":"Strict cohort: confirmed availability and independently checked actual start required."}</p><BettorLabDashboard data={data}/></>;'
Write-Output 'Separate cohort navigation enabled.'
