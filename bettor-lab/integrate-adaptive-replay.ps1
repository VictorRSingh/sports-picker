$ErrorActionPreference='Stop'
Set-Location 'E:\Coding apps\sports-picker'
$p=Join-Path (Get-Location) 'bettor-lab/retrospective.mjs'
$s=[IO.File]::ReadAllText($p)
function Replace-Exact($old,$new){if(!$script:s.Contains($old)){throw "Missing anchor: $old"};$script:s=$script:s.Replace($old,$new)}
Replace-Exact "import {profiles} from './engine.mjs';" "import {profiles} from './engine.mjs';`nimport {adaptiveLine,ADAPTIVE_METHOD} from './adaptive-line.mjs';"
Replace-Exact 'export function replay(input,{detailed=false}={}){' @'
export const ADAPTIVE_PROTOCOL=Object.freeze({...PROTOCOL,version:'retro-v2',thresholds:null,metrics:Object.keys(PROTOCOL.thresholds),adaptiveMethod:ADAPTIVE_METHOD,scope:'Retrospective adaptive half-point thresholds, not actual sportsbook markets. Same completed-game slate reconstructed after the fact; roster inferred from earlier appearances. No historical point-in-time data vintage, verified availability, prices, ROI or independent opponent-defense data.'});
export function replay(input,{detailed=false,adaptive=false}={}){
'@
Replace-Exact 'for(const [metric,line] of Object.entries(PROTOCOL.thresholds)){' 'for(const [metric,fixedLine] of Object.entries(PROTOCOL.thresholds)){'
Replace-Exact 'const vs=season.filter(r=>r.opponent===opponent);' @'
const lineEvidence=adaptive?adaptiveLine(season,recent,metric):null;
     const line=lineEvidence?.line??fixedLine;
     const vs=season.filter(r=>r.opponent===opponent);
'@
Replace-Exact 'roleProxy:mean>=12&&mean<=26});' 'roleProxy:mean>=12&&mean<=26,...(adaptive?{lineEvidence}:{})});'
Replace-Exact 'return {protocol:PROTOCOL,inputDigest:' 'return {protocol:adaptive?ADAPTIVE_PROTOCOL:PROTOCOL,inputDigest:'
[IO.File]::WriteAllText($p,$s)
node --test bettor-lab/retrospective.test.mjs
