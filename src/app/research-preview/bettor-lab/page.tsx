import {createHash} from "node:crypto";
import {readdir,readFile,stat} from "node:fs/promises";
import {join,resolve} from "node:path";
import {notFound} from "next/navigation";
import BettorLabDashboard from "@/components/research/BettorLabDashboard";
import type {ComponentProps} from "react";
import type {HistoricalProfile,HistoricalDay} from "@/components/research/BettorLabDashboard";
export const dynamic="force-dynamic";
export const runtime="nodejs";
type Json=Record<string,any>;
type DashboardData=ComponentProps<typeof BettorLabDashboard>["data"];
type Ticket=DashboardData["tickets"][number];
const digest=(value:unknown)=>createHash("sha256").update(JSON.stringify(value)).digest("hex");
const ids=["conservative","balanced","high-risk","value","role-player","matchup","contrarian","control"];
const empty:DashboardData={days:0,profiles:[],tickets:[],error:null};
async function files(path:string):Promise<string[]>{
 try{return await readdir(path);}catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return [];throw e;}
}
async function checked(path:string):Promise<{digest:string;payload:Json}>{
 const info=await stat(path);if(!info.isFile()||info.size>16*1024*1024)throw Error("Archive file is missing or exceeds the 16 MiB limit.");
 const envelope=JSON.parse(await readFile(path,"utf8"));
 if(!envelope.payload||typeof envelope.payload!=="object"||envelope.digest!==digest(envelope.payload))throw Error("Archive digest validation failed.");
 return envelope;
}
function safeTicket(t:Json,day:string,strategyVersion:string,names:Map<string,string>):Ticket{
 if(!ids.includes(t.profile)||!["virtual-ticket","no-bet"].includes(t.state)||!["win","loss","unresolved","no-bet"].includes(t.result)||!Array.isArray(t.legs)||typeof t.stake!=="number"||!(t.net===null||Number.isFinite(t.net)))throw Error("Invalid ticket contract.");
 return {profile:t.profile,day,strategyVersion,eligibleCount:Number.isSafeInteger(t.eligibleCount)?t.eligibleCount:undefined,requiredLegs:Number.isSafeInteger(t.requiredLegs)?t.requiredLegs:undefined,qualifyingGames:Number.isSafeInteger(t.qualifyingGames)?t.qualifyingGames:undefined,state:t.state,result:t.result,reason:typeof t.reason==="string"?t.reason:undefined,stake:t.stake,combinedOdds:Number.isFinite(t.combinedOdds)?t.combinedOdds:null,net:t.net,legs:t.legs.map((l:Json)=>{
  if(typeof l.playerId!=="string"||typeof l.eventId!=="string"||typeof l.metric!=="string"||!["over","under"].includes(l.side)||!Number.isFinite(l.line)||!["win","loss","unresolved"].includes(l.result))throw Error("Invalid leg contract.");
  return {playerId:l.playerId,eventId:l.eventId,metric:l.metric,side:l.side,line:l.line,result:l.result,playerName:typeof l.playerName==="string"?l.playerName:names.get(l.playerId),book:typeof l.book==="string"?l.book:undefined,valueMethod:t.profile==="value"&&l.calibrationAccepted!==true&&l.evidence?.valueMethod==="leave-one-book-out-no-vig-v1"?"Market consensus (experimental)":undefined,roleProxy:t.profile==="role-player"&&l.evidence?.roleProxy==="limited-minutes"?"Limited-minutes role proxy":undefined,matchup:typeof l.homeTeam==="string"&&typeof l.awayTeam==="string"?l.awayTeam+" @ "+l.homeTeam:undefined,odds:Number.isFinite(l.odds)?l.odds:undefined,observed:Number.isSafeInteger(l.observation?.value)?l.observation.value:undefined,researchScore:Number.isFinite(l.researchScore)?l.researchScore:undefined};
 })};
}
async function loadArchive(cohort:"strict"|"morning-v1"|"revised"|"recovery"):Promise<DashboardData>{
 const strict=resolve(process.env.BETTOR_LAB_STORE||join(process.cwd(),"bettor-lab","local-runs"));
 const morning=resolve(process.env.BETTOR_LAB_MORNING_STORE||join(process.cwd(),"bettor-lab","local-morning-runs"));
 if(strict===morning)throw Error("Cohort archives must be separate.");
 const dir=cohort==="recovery"?join(morning,"recovery"):cohort==="revised"?join(morning,"revised"):cohort==="morning-v1"?morning:strict;
 const days=(await files(dir)).filter(x=>/^\d{4}-\d{2}-\d{2}$/.test(x)).sort();
 if(days.length>1000)throw Error("Archive exceeds the 1,000 day preview limit.");
 const tickets:Ticket[]=[];let dayCount=0;
 for(const day of days){
  const root=join(dir,day);
  if(!(await files(root)).includes("capture.json"))continue;
  const capture=(await checked(join(root,"capture.json"))).payload;
  if(capture.day!==day||!capture.run||capture.run.mode!=="simulation-only"||capture.run.version!=="bl1-v1"||(capture.run.cohort??"strict")!==(cohort==="revised"||cohort==="recovery"?"morning-v1":cohort)||!Array.isArray(capture.run.tickets))throw Error("Invalid capture contract.");
  if(cohort==="recovery"&&(capture.snapshot?.recovery?.kind!=="late-paper-run"||capture.snapshot.recovery.excludedFromMorningCohortResults!==true))throw Error("Invalid recovery archive.");
  const journal=join(root,"settlements");
  const revisions=(await files(journal)).filter(x=>/^\d{6}\.json$/.test(x)).sort();
  let prior:string|null=null,report:Json|null=null;
  for(let i=0;i<revisions.length;i++){
   const entry=await checked(join(journal,revisions[i])),p=entry.payload;
   if(p.day!==day||p.revision!==i+1||p.previousDigest!==prior||p.reportDigest!==digest(p.report)||revisions[i]!==String(i+1).padStart(6,"0")+".json")throw Error("Settlement journal chain failure.");
   report=p.report;
   if(!report||report.mode!=="simulation-only"||report.runDigest!==digest(capture.run)||!Array.isArray(report.tickets))throw Error("Settlement does not match capture.");
   prior=entry.digest;
  }
  const rows=report?.tickets??capture.run.tickets.map((t:Json)=>t.state==="no-bet"?{...t,result:"no-bet",net:0}:{...t,result:"unresolved",net:null,legs:t.legs.map((l:Json)=>({...l,result:"unresolved"}))});
  if(rows.length!==ids.length||new Set(rows.map((t:Json)=>t.profile)).size!==ids.length)throw Error("Incomplete or duplicate profile records.");
  const names=new Map<string,string>();
  if(cohort==="morning-v1"){try{const workflow=resolve(process.env.BETTOR_LAB_WORKFLOW_STORE||join(process.cwd(),"bettor-lab","local-workflow"));
    const source=(await checked(join(workflow,day,"source.json"))).payload;
    if(source.date===day&&Array.isArray(source.odds?.rows))for(const q of source.odds.rows)if(typeof q.player_id==="string"&&typeof q.provider_name==="string")names.set(q.player_id,q.provider_name);
   }catch{/* Historical IDs remain visible if the optional name evidence is unavailable. */}}
  tickets.push(...rows.map((t:Json)=>safeTicket(t,day,capture.run.strategyVersion??"morning-strategies-v1",names)));dayCount++;
 }
 const profiles=dayCount?ids.map(profile=>{
  const ts=tickets.filter(t=>t.profile===profile),resolved=ts.filter(t=>t.result==="win"||t.result==="loss"),legs=ts.flatMap(t=>t.legs),graded=legs.filter(l=>l.result==="win"||l.result==="loss");
  const stake=resolved.reduce((n,t)=>n+t.stake,0),net=resolved.reduce((n,t)=>n+(t.net??0),0);let equity=100,peak=100,drawdown=0;
  for(const t of resolved){equity+=t.net??0;peak=Math.max(peak,equity);drawdown=Math.max(drawdown,peak-equity);}
  return {profile,tickets:resolved.length,noBets:ts.filter(t=>t.result==="no-bet").length,unresolved:ts.filter(t=>t.result==="unresolved").length,legs:graded.length,unresolvedLegs:legs.filter(l=>l.result==="unresolved").length,legHitRate:graded.length?graded.filter(l=>l.result==="win").length/graded.length:null,ticketHitRate:resolved.length?resolved.filter(t=>t.result==="win").length/resolved.length:null,stake,net,roi:stake?net/stake:null,virtualEquity:equity,maxDrawdown:drawdown};
 }):[];
 return {days:dayCount,profiles,tickets,error:null};
}
export default async function BettorLabPage({searchParams}:{searchParams:Promise<{cohort?:string;day?:string}>}){
 if(process.env.SPORTS_RESEARCH_PRIVATE_PREVIEW!=="1"||process.env.SPORTS_DESKTOP_RESEARCH!=="1")notFound();
 const query=await searchParams;const cohort=query.cohort==="recovery"?"recovery":query.cohort==="revised"?"revised":query.cohort==="strict"?"strict":"morning-v1";
 let data=empty;try{data=await loadArchive(cohort);}catch(e){data={...empty,error:e instanceof Error?e.message:"Local archive unavailable."};}
 let history:HistoricalProfile[]=[],historicalDays:HistoricalDay[]=[];
 try{const r=(await checked(join(process.cwd(),"bettor-lab","local-retrospective","retro-v1.json"))).payload;
 if(r.protocol?.version==="retro-v1"&&Array.isArray(r.summary)&&r.summary.length===9&&Array.isArray(r.daily)&&r.daily.length===30){history=r.summary;historicalDays=r.daily;}}catch{}
 return <><nav className="mb-4 flex gap-3 text-sm" aria-label="Experiment cohorts"><a className="sp-nav-link" aria-current={cohort==="morning-v1"?"page":undefined} href="?cohort=morning">Morning experiment</a><a className="sp-nav-link" aria-current={cohort==="revised"?"page":undefined} href="?cohort=revised">Revised tickets</a><a className="sp-nav-link" aria-current={cohort==="recovery"?"page":undefined} href="?cohort=recovery">Recovery tickets</a><a className="sp-nav-link" aria-current={cohort==="strict"?"page":undefined} href="?cohort=strict">Strict experiment</a><a className="sp-nav-link" href="/research-preview/bettor-lab/retrospective">Retrospective</a><a className="sp-nav-link" href="/research-preview/bettor-lab/shadow">V3 Shadow research</a></nav><p className="mb-4 text-xs text-slate-400">{cohort==="recovery"?"Late paper recovery: actual capture time, Covers and PropLine reference agreement, separate performance totals. Not verified PROLINE+.":cohort==="revised"?"Separate pregame revisions using fresh mainstream lines; excluded from morning experiment totals. Reference odds, not PROLINE+.":cohort==="morning-v1"?"Provisional morning cohort: expected lineups and provider-final results; actual tipoff not independently verified.":"Strict cohort: confirmed availability and independently checked actual start required."}</p><BettorLabDashboard data={data} history={history} historicalDays={historicalDays} selectedDay={query.day} cohort={cohort==="morning-v1"?"morning":cohort}/></>;
}
