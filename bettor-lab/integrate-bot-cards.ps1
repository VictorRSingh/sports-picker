$ErrorActionPreference='Stop'
Set-Location 'E:\Coding apps\sports-picker'
function Edit-Exact($rel,$old,$new){
 $p=Join-Path (Get-Location) $rel
 $s=[IO.File]::ReadAllText($p)
 if(!$s.Contains($old)){throw "Missing anchor: $rel :: $old"}
 [IO.File]::WriteAllText($p,$s.Replace($old,$new))
}
Edit-Exact 'src/app/research-preview/bettor-lab/page.tsx' 'import type {ComponentProps} from "react";' 'import type {ComponentProps} from "react";
import type {HistoricalProfile,HistoricalDay} from "@/components/research/BettorLabDashboard";'
Edit-Exact 'src/app/research-preview/bettor-lab/page.tsx' 'return {profile:t.profile,day,state:t.state,result:t.result,stake:t.stake,' 'return {profile:t.profile,day,state:t.state,result:t.result,reason:typeof t.reason==="string"?t.reason:undefined,stake:t.stake,'
Edit-Exact 'src/app/research-preview/bettor-lab/page.tsx' 'return {playerId:l.playerId,eventId:l.eventId,metric:l.metric,side:l.side,line:l.line,result:l.result};' 'return {playerId:l.playerId,eventId:l.eventId,metric:l.metric,side:l.side,line:l.line,result:l.result,playerName:typeof l.playerName==="string"?l.playerName:undefined,matchup:typeof l.homeTeam==="string"&&typeof l.awayTeam==="string"?l.awayTeam+" @ "+l.homeTeam:undefined,odds:Number.isFinite(l.odds)?l.odds:undefined,observed:Number.isSafeInteger(l.observation?.value)?l.observation.value:undefined,researchScore:Number.isFinite(l.researchScore)?l.researchScore:undefined};'
Edit-Exact 'src/app/research-preview/bettor-lab/page.tsx' ' let data=empty;try{data=await loadArchive(cohort);}catch(e){data={...empty,error:e instanceof Error?e.message:"Local archive unavailable."};}' ' let data=empty;try{data=await loadArchive(cohort);}catch(e){data={...empty,error:e instanceof Error?e.message:"Local archive unavailable."};}
 let history:HistoricalProfile[]=[],historicalDays:HistoricalDay[]=[];
 try{const r=(await checked(join(process.cwd(),"bettor-lab","local-retrospective","retro-v1.json"))).payload;
 if(r.protocol?.version==="retro-v1"&&Array.isArray(r.summary)&&r.summary.length===9&&Array.isArray(r.daily)&&r.daily.length===30){history=r.summary;historicalDays=r.daily;}}catch{}'
Edit-Exact 'src/app/research-preview/bettor-lab/page.tsx' '<BettorLabDashboard data={data}/>' '<BettorLabDashboard data={data} history={history} historicalDays={historicalDays}/>'
Edit-Exact 'src/app/research-preview/bettor-lab/retrospective/page.tsx' 'import {notFound} from "next/navigation";' 'import {notFound} from "next/navigation";
import {HistoricalBotCards} from "@/components/research/BettorLabDashboard";
import type {HistoricalDay} from "@/components/research/BettorLabDashboard";'
Edit-Exact 'src/app/research-preview/bettor-lab/retrospective/page.tsx' 'daily:Array<{day:string;candidates:number;recordedGames:number}>' 'daily:Array<HistoricalDay&{candidates:number;recordedGames:number}>'
Edit-Exact 'src/app/research-preview/bettor-lab/retrospective/page.tsx' '  <section className="overflow-x-auto rounded-xl border border-slate-700 p-4"><h2 className="text-lg font-semibold">Profile comparisons</h2>' '  <div><h2 className="text-lg font-semibold">Eight experimental profiles</h2><p className="mt-1 text-xs text-slate-400">Daily outcomes: green correct, red incorrect, amber unresolved, gray abstained. Historical results only.</p></div>
  <HistoricalBotCards profiles={data.summary} days={data.daily}/>
  <section className="overflow-x-auto rounded-xl border border-slate-700 p-4"><h2 className="text-lg font-semibold">Profile comparisons and frequency baseline</h2>'
Write-Output 'Card layout wired to validated archives.'
