$ErrorActionPreference='Stop'
Set-Location 'E:\Coding apps\sports-picker'
function Replace-Exact($rel,$old,$new){
 $p=Join-Path (Get-Location) $rel
 $s=[IO.File]::ReadAllText($p)
 if(!$s.Contains($old)){throw "Missing anchor: $rel :: $old"}
 [IO.File]::WriteAllText($p,$s.Replace($old,$new))
}
Replace-Exact 'src/components/research/HistoricalDecisionExplorer.tsx' 'records.findLast(' '[...records].reverse().find('
Replace-Exact 'src/components/research/BettorLabDashboard.tsx' 'type Profile=' 'import HistoricalDecisionExplorer from "./HistoricalDecisionExplorer";
import type {ReplayDay} from "./HistoricalDecisionExplorer";
type Profile='
Replace-Exact 'src/components/research/BettorLabDashboard.tsx' 'export type HistoricalDay={day:string;results:Array<{profile:string;state:string;legs:number;correct:number;unresolved:number}>};' 'export type HistoricalDay=ReplayDay;'
Replace-Exact 'src/components/research/BettorLabDashboard.tsx' 'export function HistoricalBotCards({profiles,days}:{profiles:HistoricalProfile[];days:HistoricalDay[]})' 'export function HistoricalBotCards({profiles,days,names={}}:{profiles:HistoricalProfile[];days:HistoricalDay[];names?:Record<string,string>})'
$p=Join-Path (Get-Location) 'src/components/research/BettorLabDashboard.tsx'
$s=[IO.File]::ReadAllText($p)
$start=$s.IndexOf('<DailyStrip days={days} profile={bot.id}/>')
$end=$s.IndexOf('</details></article>',$start)
if($start -lt 0 -or $end -lt 0){throw 'Historical details block not found'}
$s=$s.Substring(0,$start)+'<HistoricalDecisionExplorer days={days} profile={bot.id} names={names}/>'+$s.Substring($end+'</details>'.Length)
[IO.File]::WriteAllText($p,$s)
Replace-Exact 'src/app/research-preview/bettor-lab/retrospective/page.tsx' ' return p as Result;' ' try{
  const f=join(process.cwd(),"bettor-lab","local-retrospective","retro-detail-v1.json");
  if((await stat(f)).size>4*1024*1024)throw Error("Detail report too large");
  const detail=JSON.parse(await readFile(f,"utf8")),q=detail.payload;
  if(detail.digest!==createHash("sha256").update(JSON.stringify(q)).digest("hex")||q.version!=="retro-detail-v1"||q.originalDigest!==e.digest)throw Error("Detail archive mismatch");
  const {version,originalDigest,...aggregate}=q;
  aggregate.daily=aggregate.daily.map((d:any)=>({...d,results:d.results.map(({reason,rankedCount,distinctGames,selections,...r}:any)=>r)}));
  if(createHash("sha256").update(JSON.stringify(aggregate)).digest("hex")!==e.digest)throw Error("Detail aggregate mismatch");
  return q as Result;
 }catch(err){if((err as NodeJS.ErrnoException).code!=="ENOENT")throw err;}
 return p as Result;'
Replace-Exact 'src/app/research-preview/bettor-lab/retrospective/page.tsx' 'Daily outcomes: green correct, red incorrect, amber unresolved, gray abstained. Historical results only.' 'Click a date square to inspect the frozen selections, thresholds, actual stats, and research rationale. Green: correct; red: incorrect; amber: unresolved; gray: abstained.'
Write-Output 'Interactive detail explorer connected.'
