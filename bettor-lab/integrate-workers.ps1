$ErrorActionPreference='Stop'
Set-Location 'E:\Coding apps\sports-picker'
$root='E:\Coding apps\sports-picker-bettor-workers-20261207'
$sets=@{
 'BL2-data'=@('bettor-lab/data-adapter.mjs','bettor-lab/data-adapter.test.mjs')
 'BL3-ledger'=@('bettor-lab/ledger.mjs','bettor-lab/ledger.test.mjs')
 'BL4-results'=@('bettor-lab/results-adapter.mjs','bettor-lab/results-adapter.test.mjs','bettor-lab/BL4.md')
 'BL5-dashboard'=@('src/app/research-preview/bettor-lab/page.tsx','src/components/research/BettorLabDashboard.tsx','bettor-lab/dashboard.test.mjs')
 'BL6-scheduler'=@('bettor-lab/scheduler.mjs','bettor-lab/scheduler.test.mjs')
 'QA-review'=@('bettor-lab/qa.test.mjs','bettor-lab/QA_REPORT.md')
}
foreach($worker in $sets.Keys){foreach($rel in $sets[$worker]){
 $source=Join-Path (Join-Path $root $worker) $rel
 $dest=Join-Path (Get-Location) $rel
 if(Test-Path $dest){throw "Destination exists: $dest"}
 if(!(Test-Path $source)){throw "Missing source: $source"}
}}
foreach($worker in $sets.Keys){foreach($rel in $sets[$worker]){
 $dest=Join-Path (Get-Location) $rel
 New-Item -ItemType Directory -Force (Split-Path $dest) | Out-Null
 Copy-Item (Join-Path (Join-Path $root $worker) $rel) $dest
}}
function Edit-Exact($rel,$old,$new){
 $p=Join-Path (Get-Location) $rel
 $s=[IO.File]::ReadAllText($p)
 if(!$s.Contains($old)){throw "Missing edit anchor: $rel :: $old"}
 [IO.File]::WriteAllText($p,$s.Replace($old,$new))
}
Edit-Exact 'bettor-lab/engine.mjs' 'JSON.stringify([c.eventId,c.playerId,c.metric]);' 'JSON.stringify([c.league,c.eventId,c.playerId,c.metric]);'
Edit-Exact 'bettor-lab/engine.mjs' "['eventId','playerId','metric'].every(k=>id(o[k]))" "['league','eventId','playerId','metric'].every(k=>id(o[k]))"
Edit-Exact 'bettor-lab/engine.test.mjs' "{eventId:'event0',playerId:" "{league:'NBA',eventId:'event0',playerId:"
Edit-Exact 'bettor-lab/engine.test.mjs' '({eventId:c.eventId,playerId:' "({league:'NBA',eventId:c.eventId,playerId:"
Edit-Exact 'bettor-lab/qa.test.mjs' "=>({eventId:'event'+i,playerId:" "=>({league:'NBA',eventId:'event'+i,playerId:"
Edit-Exact 'bettor-lab/qa.test.mjs' 'settlement currently ignores event league when matching observation identity' 'settlement rejects mismatched event league'
Edit-Exact 'bettor-lab/qa.test.mjs' "assert.equal(settled.tickets.find(t=>t.profile==='conservative').result,'win')" "assert.equal(settled.tickets.find(t=>t.profile==='conservative').result,'unresolved')"
Edit-Exact 'bettor-lab/results-adapter.mjs' 'observations.push({...identify,' "observations.push({league:'NBA',...identify,"
Edit-Exact 'bettor-lab/results-adapter.mjs' 'String(x.personId) === String(leg.playerId)' "String(x.personId) === String(leg.playerId).replace(/^nba:/,'')"
Edit-Exact 'bettor-lab/results-adapter.mjs' "threePointersMade: 'threePointersMade', fg3m: 'threePointersMade'" "threes: 'threePointersMade', threePointersMade: 'threePointersMade', fg3m: 'threePointersMade', steals:'steals', blocks:'blocks'"
Edit-Exact 'bettor-lab/results-adapter.test.mjs' "built.observations[0],{eventId:" "built.observations[0],{league:'NBA',eventId:"
Edit-Exact 'bettor-lab/data-adapter.mjs' 'const digest = value => createHash(' 'const digest = value => createHash('
Edit-Exact 'bettor-lab/data-adapter.mjs' '.update(JSON.stringify(value))' '.update(typeof value === "string" ? value : JSON.stringify(value))'
Edit-Exact 'bettor-lab/data-adapter.mjs' '{research, odds, context, asOf, sourceId}' '{research, odds, context, asOf, sourceId, rawResearch, rawOdds}'
Edit-Exact 'bettor-lab/data-adapter.mjs' 'context.odds_sha256 !== digest(odds) || context.research_sha256 !== digest(research)' 'context.odds_sha256 !== digest(rawOdds ?? odds) || context.research_sha256 !== digest(rawResearch ?? research)'
Edit-Exact 'bettor-lab/data-adapter.mjs' 'perf = player.performance?.[metric]' 'perf = player.performance?.[q.metric] ?? player.performance?.[metric]'
Edit-Exact 'bettor-lab/data-adapter.mjs' 'finite(o?.metrics?.[metric])' 'finite(o?.metrics?.[q.metric] ?? o?.metrics?.[metric])'
Edit-Exact 'bettor-lab/data-adapter.mjs' 'o.metrics[metric] > Number(q.line) : o.metrics[metric] < Number(q.line)' '(o.metrics[q.metric] ?? o.metrics[metric]) > Number(q.line) : (o.metrics[q.metric] ?? o.metrics[metric]) < Number(q.line)'
Edit-Exact 'src/components/research/WorkspaceNav.tsx' 'export default function WorkspaceNav(){' 'export default function WorkspaceNav({showBettorLab=false}:{showBettorLab?:boolean}={}){'
Edit-Exact 'src/components/research/WorkspaceNav.tsx' '{items.map(item=>' '{[...items,...(showBettorLab?[{name:"Bettor Lab",href:"/research-preview/bettor-lab"}]:[])].map(item=>'
# Keep shared release layout unchanged: only show the extra desktop link in the source nav via wrapper prop.
Edit-Exact 'src/app/research-preview/layout.tsx' '<WorkspaceNav/>' '<WorkspaceNav showBettorLab={process.env.NODE_ENV==="development"&&process.env.SPORTS_DESKTOP_RESEARCH==="1"}/>'
Write-Output 'Worker files copied and identity/metric fixes applied.'
node --test bettor-lab/engine.test.mjs bettor-lab/cli.test.mjs bettor-lab/data-adapter.test.mjs bettor-lab/ledger.test.mjs bettor-lab/results-adapter.test.mjs bettor-lab/dashboard.test.mjs bettor-lab/scheduler.test.mjs bettor-lab/qa.test.mjs
exit $LASTEXITCODE
