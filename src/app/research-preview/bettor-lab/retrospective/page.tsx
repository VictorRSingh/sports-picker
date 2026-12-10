import {createHash} from "node:crypto";
import {readFile,stat} from "node:fs/promises";
import {join} from "node:path";
import {notFound} from "next/navigation";
import {HistoricalBotCards} from "@/components/research/BettorLabDashboard";
import type {HistoricalDay} from "@/components/research/BettorLabDashboard";
export const dynamic="force-dynamic";
export const runtime="nodejs";
type Summary={profile:string;days:number;resolved:number;correct:number;abstained:number;unresolved:number;resolvedLegs:number;correctLegs:number;unresolvedLegs:number;ticketAccuracy:number|null;legAccuracy:number|null};
type Result={protocol:{version:string;start:string;end:string;thresholds:Record<string,number>|null;scope:string};recordedDays:number;recordedGames:number;daily:Array<HistoricalDay&{candidates:number;recordedGames:number}>;summary:Summary[]};
async function load(adaptive:boolean):Promise<Result>{
 if(adaptive){
  const file=join(process.cwd(),"bettor-lab","local-retrospective","retro-v2.json");
  if((await stat(file)).size>4*1024*1024)throw Error("Report too large");
  const e=JSON.parse(await readFile(file,"utf8")),p=e.payload;
  if(!p||e.digest!==createHash("sha256").update(JSON.stringify(p)).digest("hex")||p.protocol?.version!=="retro-v2"||!Array.isArray(p.daily)||p.daily.length!==30||!Array.isArray(p.summary)||p.summary.length!==9)throw Error("Invalid adaptive archive");
  return p as Result;
 }
 const file=join(process.cwd(),"bettor-lab","local-retrospective","retro-v1.json");
 if((await stat(file)).size>4*1024*1024)throw Error("Report too large");
 const e=JSON.parse(await readFile(file,"utf8"));
 if(!e.payload||e.digest!==createHash("sha256").update(JSON.stringify(e.payload)).digest("hex"))throw Error("Report integrity check failed");
 const p=e.payload;
 if(p.protocol?.version!=="retro-v1"||!Array.isArray(p.daily)||p.daily.length!==30||!Array.isArray(p.summary)||p.summary.length!==9)throw Error("Invalid report");
 try{
  const f=join(process.cwd(),"bettor-lab","local-retrospective","retro-detail-v1.json");
  if((await stat(f)).size>4*1024*1024)throw Error("Detail report too large");
  const detail=JSON.parse(await readFile(f,"utf8")),q=detail.payload;
  if(detail.digest!==createHash("sha256").update(JSON.stringify(q)).digest("hex")||q.version!=="retro-detail-v1"||q.originalDigest!==e.digest)throw Error("Detail archive mismatch");
  const {version,originalDigest,...aggregate}=q;
  aggregate.daily=aggregate.daily.map((d:any)=>({...d,results:d.results.map(({reason,rankedCount,distinctGames,selections,...r}:any)=>r)}));
  if(createHash("sha256").update(JSON.stringify(aggregate)).digest("hex")!==e.digest)throw Error("Detail aggregate mismatch");
  return q as Result;
 }catch(err){if((err as NodeJS.ErrnoException).code!=="ENOENT")throw err;}
 return p as Result;
}
export default async function Retrospective({searchParams}:{searchParams:Promise<{version?:string}>}){
 if(process.env.SPORTS_RESEARCH_PRIVATE_PREVIEW!=="1"||process.env.SPORTS_DESKTOP_RESEARCH!=="1")notFound();
 const adaptive=(await searchParams).version!=="v1";let data:Result;try{data=await load(adaptive);}catch{return <section className="p-6"><a href="/research-preview/bettor-lab">Back to Bettor Lab</a><h1 className="mt-4 text-xl font-bold">Historical report unavailable</h1><p>Run the local retrospective command first.</p></section>;}
 let names:Record<string,string>={};try{const f=join(process.cwd(),".cache","desktop-research","bettor-retro-names.json");if((await stat(f)).size<1024*1024){const n=JSON.parse(await readFile(f,"utf8"));if(n.version===1&&n.names&&typeof n.names==="object"){names=Object.fromEntries(Object.entries(n.names).filter(([k,v])=>/^\d+$/.test(k)&&typeof v==="string"&&v.length<=150)) as Record<string,string>;}}}catch{}
 const pct=(x:number|null)=>x===null?"—":(100*x).toFixed(1)+"%";
 return <main className="space-y-5 p-4">
  <nav className="flex gap-4 text-sm"><a className="sp-nav-link" href="/research-preview/bettor-lab">Morning experiment</a><a className="sp-nav-link" href="/research-preview/bettor-lab?cohort=strict">Strict experiment</a><span aria-current="page" className="font-semibold">Retrospective</span></nav>
  <div className="flex flex-wrap gap-2"><a className="sp-nav-link" aria-current={adaptive?"page":undefined} href="?version=v2">V2 Adaptive lines</a><a className="sp-nav-link" aria-current={!adaptive?"page":undefined} href="?version=v1">V1 Fixed thresholds</a></div><header className="rounded-2xl border border-slate-700 bg-[#182335] p-6"><p className="text-sm text-slate-400">Historical research • {data.protocol.start} – {data.protocol.end}</p><h1 className="mt-2 text-3xl font-bold">30-day retrospective: {adaptive?"V2 Adaptive lines":"V1 Fixed thresholds"}</h1><p className="mt-3 text-sm text-amber-200">{adaptive?"Player-specific synthetic thresholds. Not actual sportsbook lines, prices, profit, or validated forecasts.":"Fixed statistical thresholds only. Not historical sportsbook odds, profit, or validated forecasts."}</p></header>
  <div className="grid grid-cols-2 gap-3 md:grid-cols-3">{[["Recorded games",data.recordedGames],["Days with recorded games",data.recordedDays],["Days with eligible candidates",data.daily.filter(d=>d.candidates>0).length]].map(([label,value])=><div key={label} className="rounded-xl border border-slate-700 p-4"><p className="text-xs text-slate-400">{label}</p><p className="mt-2 text-2xl font-bold">{value}</p></div>)}</div>
  <div><h2 className="text-lg font-semibold">Eight experimental profiles</h2><p className="mt-1 text-xs text-slate-400">Click a date square to inspect the frozen selections, thresholds, actual stats, and research rationale. Green: correct; red: incorrect; amber: unresolved; gray: abstained.</p></div>
  <HistoricalBotCards key={adaptive?"v2":"v1"} profiles={data.summary} days={data.daily} names={names} adaptive={adaptive}/>
  <section className="overflow-x-auto rounded-xl border border-slate-700 p-4"><h2 className="text-lg font-semibold">Profile comparisons and frequency baseline</h2><p className="my-2 text-xs text-slate-400">Accuracy is conditional on resolved observations. Missing results and abstentions are retained. Different leg counts are not directly comparable.</p><table className="w-full text-left text-sm"><thead><tr>{["Profile","Correct / resolved","Leg accuracy","Ticket accuracy","Unresolved","Abstained"].map(x=><th key={x} className="border-b border-slate-700 p-2">{x}</th>)}</tr></thead><tbody>{data.summary.map(s=><tr key={s.profile}><td className="border-b border-slate-800 p-2 capitalize">{s.profile.replaceAll("-"," ")}</td><td className="p-2">{s.correct}/{s.resolved}</td><td className="p-2">{pct(s.legAccuracy)}</td><td className="p-2">{pct(s.ticketAccuracy)}</td><td className="p-2">{s.unresolved}</td><td className="p-2">{s.abstained}</td></tr>)}</tbody></table></section>
  <section className="rounded-xl border border-slate-700 p-4"><h2 className="font-semibold">Method and limitations</h2><p className="mt-2 text-sm text-slate-300">{data.protocol.scope} The role-player profile uses prior minutes as a proxy. The value profile abstains without genuine prices and calibration. Missing matchup evidence is not imputed. Synthetic thresholds, discrete stats and small samples can produce misleading accuracy.</p>{adaptive?<p className="mt-2 text-sm text-slate-300">Method: 60% prior season median adjusted by recent-to-season median minutes ratio (bounded 0.85 to 1.15), plus 40% last-ten median; round down then add 0.5. No independent opponent-defense adjustment. Low-count stats may remain skewed.</p>:<p className="mt-2 text-sm text-slate-300">Fixed thresholds: {Object.entries(data.protocol.thresholds??{}).map(([k,v])=>k+" "+v).join(" · ")}</p>}<p className="mt-2 text-xs text-slate-400">This report is separate from the prospective archive and does not update the daily pilot.</p></section>
 </main>;
}
