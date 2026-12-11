import {createHash} from "node:crypto";
import {lstat,readFile,readdir} from "node:fs/promises";
import {join} from "node:path";
import {notFound} from "next/navigation";
export const dynamic="force-dynamic";
export const runtime="nodejs";
type Row={eventId:string;playerId:string;team:string;metric:string;startsAt:string;baseline:number;estimate:number;active:boolean;expectedMinutes:number|null;lineup:{role:string;recency:string;evidenceClass:string};injuries:{ownStatus:string;teammates:{playerId:string;status:string;reportAt?:string|null}[]}};
type Archive={version:string;mode:string;day:string;frozenAt:string;rows:Row[]};
type Score={n:number;active:number;baselineMAE:number;variantMAE:number;baselineRMSE:number;variantRMSE:number};
type Report={version:string;mode:string;day:string;archiveDigest:string;asOf:string;frozenRows:number;settledRows:number;unresolvedRows:number;eventsTotal:number;finalEvents:number;scores:Record<string,Score>;unresolved:Record<string,number>};
const hash=(x:unknown)=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
const date=/^\d{4}-\d{2}-\d{2}$/;
const hex=/^[a-f0-9]{64}$/;
const num=(x:unknown):x is number=>typeof x==="number"&&Number.isFinite(x)&&x>=0;
const integer=(x:unknown):x is number=>num(x)&&Number.isSafeInteger(x);
const metrics=["points","rebounds","assists","threes","steals","blocks"];
async function files(dir:string){try{const s=await lstat(dir);if(!s.isDirectory()||(s.mode&0o077)!==0)throw Error("Invalid private store");return await readdir(dir);}catch(e){if((e as NodeJS.ErrnoException).code==="ENOENT")return [];throw e;}}
async function checked<T>(path:string):Promise<{digest:string;payload:T}>{
 const s=await lstat(path);if(!s.isFile()||s.size>32*1024*1024||(s.mode&0o077)!==0)throw Error("Invalid private file");
 const e=JSON.parse(await readFile(path,"utf8"));if(!e.payload||!hex.test(e.digest)||e.digest!==hash(e.payload))throw Error("Archive integrity failure");return e;
}
function validateArchive(a:Archive,day:string){
 if(a.version!=="v3-shadow-v1"||a.mode!=="research-only"||a.day!==day||!Number.isFinite(Date.parse(a.frozenAt))||!Array.isArray(a.rows)||!a.rows.length||a.rows.length>10000)throw Error("Invalid shadow archive");
 const seen=new Set<string>();
 for(const r of a.rows){
  const k=JSON.stringify([r.eventId,r.playerId,r.metric]);
  if(seen.has(k)||!/^\d{1,24}$/.test(r.eventId)||!/^nba:[1-9]\d*$/.test(r.playerId)||!metrics.includes(r.metric)||!num(r.baseline)||!num(r.estimate)||typeof r.active!=="boolean"||!(r.expectedMinutes===null||num(r.expectedMinutes))||!/^([A-Z]{2,3})$/.test(r.team)||!Number.isFinite(Date.parse(r.startsAt))||Date.parse(r.startsAt)-Date.parse(a.frozenAt)<900000||typeof r.lineup?.role!=="string"||typeof r.lineup?.recency!=="string"||typeof r.lineup?.evidenceClass!=="string"||typeof r.injuries?.ownStatus!=="string"||!Array.isArray(r.injuries.teammates)||r.injuries.teammates.some(t=>!/^nba:[1-9]\d*$/.test(t.playerId)||typeof t.status!=="string"))throw Error("Invalid research row");
  seen.add(k);
 }
}
function validateReport(r:Report,a:Archive,digest:string){
 if(r.version!=="v3-shadow-settlement-v1"||r.mode!=="research-only"||r.day!==a.day||r.archiveDigest!==digest||r.frozenRows!==a.rows.length||!integer(r.settledRows)||!integer(r.unresolvedRows)||r.settledRows+r.unresolvedRows!==r.frozenRows||!integer(r.finalEvents)||!integer(r.eventsTotal)||r.eventsTotal!==new Set(a.rows.map(x=>x.eventId)).size||r.finalEvents>r.eventsTotal||!Number.isFinite(Date.parse(r.asOf))||Date.parse(r.asOf)<Date.parse(a.frozenAt)||!r.scores||!r.unresolved)throw Error("Invalid settlement report");
 for(const v of Object.values(r.scores))if(!integer(v.n)||!integer(v.active)||v.active>v.n||v.n>r.settledRows||![v.baselineMAE,v.variantMAE,v.baselineRMSE,v.variantRMSE].every(num))throw Error("Invalid comparative scores");
 if(metrics.reduce((s,m)=>s+(r.scores[m]?.n??0),0)!==r.settledRows||!Object.values(r.unresolved).every(integer)||Object.values(r.unresolved).reduce((s,v)=>s+v,0)!==r.unresolvedRows)throw Error("Settlement totals mismatch");
}
const fmt=(v:number)=>v.toFixed(2);
export default async function ShadowPage({searchParams}:{searchParams:Promise<{day?:string;metric?:string}>}){
 if(process.env.SPORTS_RESEARCH_PRIVATE_PREVIEW!=="1"||process.env.SPORTS_DESKTOP_RESEARCH!=="1")notFound();
 const q=await searchParams;
 const root=join(process.cwd(),"bettor-lab","local-shadow");
 let days:string[]=[],archive:Archive|null=null,report:Report|null=null,error=false;
 try{
  const candidates=(await files(root)).filter(x=>date.test(x)).sort().reverse();
  if(candidates.length>1000)throw Error("Too many days");
  // A failed or skipped capture may have a workflow receipt but no frozen archive.
  for(const day of candidates)if((await files(join(root,day))).includes("shadow.json"))days.push(day);
  const day=q.day&&date.test(q.day)&&days.includes(q.day)?q.day:days[0];
  if(day){
   const dir=join(root,day);await files(dir);
   const e=await checked<Archive>(join(dir,"shadow.json"));validateArchive(e.payload,day);archive=e.payload;
   const names=(await files(join(dir,"reports"))).filter(x=>/^[a-f0-9]{64}\.json$/.test(x));
   if(names.length>128)throw Error("Too many reports");
   for(const name of names){
    const r=await checked<Report>(join(dir,"reports",name));if(name!==r.digest+".json")throw Error("Report filename mismatch");
    validateReport(r.payload,archive,e.digest);
    if(!report||r.payload.settledRows>report.settledRows||(r.payload.settledRows===report.settledRows&&Date.parse(r.payload.asOf)>Date.parse(report.asOf)))report=r.payload;
   }
  }
 }catch{error=true;archive=null;report=null;}
 const a=archive;
 const selected=metrics.includes(q.metric??"")?q.metric:"all";
 const rows=a?.rows.filter(r=>selected==="all"||r.metric===selected)??[];
 const total=a?.rows.length??0,settled=report?.settledRows??0;
 const stats=[["Frozen estimates",total],["Player-event identities",new Set(a?.rows.map(r=>JSON.stringify([r.eventId,r.playerId]))??[]).size],["Reported teammate out",a?.rows.filter(r=>r.injuries.teammates.some(t=>t.status==="out")).length??0],["Settled observations",settled]];
 return <main className="space-y-6">
  <nav className="flex gap-3 text-sm"><a className="sp-nav-link" href="/research-preview/bettor-lab">V2 Bettor Lab</a><span aria-current="page">V3 Shadow research</span></nav>
  <header><p className="text-xs uppercase tracking-wider text-slate-400">Private research · independent of V2</p><h1 className="text-3xl font-bold">V3 Shadow evaluation</h1><p className="mt-2 text-sm text-slate-400">Frozen pregame workload estimates. No wagering, ticket generation or validated predictive advantage. Participation is conditional; missing injury reports are unknown.</p></header>
  {error?<p role="alert">Private shadow archive unavailable or invalid.</p>:!a?<p>No published shadow archive.</p>:<>
   <nav aria-label="Research dates" className="flex flex-wrap gap-3 text-sm">{days.map(d=><a key={d} className="sp-nav-link" aria-current={d===a.day?"page":undefined} href={"?day="+d}>{d}</a>)}</nav>
   <p className="text-xs text-slate-400">Frozen {a.frozenAt} · {a.rows.filter(r=>r.lineup.evidenceClass==="provider-reported-confirmed").length} provider-reported confirmed lineup observations · all other evidence provisional.</p>
   <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{stats.map(([k,v])=><div key={k} className="rounded-lg border border-slate-700 p-4"><p className="text-xs text-slate-400">{k}</p><p className="text-2xl font-semibold tabular-nums">{v}</p></div>)}</div>
   <section className="rounded-lg border border-slate-700 p-4"><h2 className="font-semibold">Settlement progress</h2><p className="mt-2 text-sm">{settled} / {total} observations resolved · {total-settled} unresolved · {report?.finalEvents??0} / {new Set(a.rows.map(r=>r.eventId)).size} final events</p><progress className="mt-3 w-full" value={settled} max={total}/>{report?<><p className="text-xs text-slate-400">Best-coverage validated report · {report.asOf}</p>{Object.entries(report.unresolved).map(([k,v])=><p key={k} className="text-xs">{k}: {v}</p>)}</>:<p className="mt-2 text-xs text-slate-400">Awaiting final results. No sample or invented results.</p>}</section>
   <section className="space-y-2"><h2 className="text-xl font-semibold">Baseline comparison</h2><p className="text-xs text-slate-400">Paired errors on observed participation only. Lower is better. Not a V2 strategy backtest.</p>{report?<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Metric","N","Baseline MAE","V3 MAE","Baseline RMSE","V3 RMSE"].map(x=><th key={x} className="p-2">{x}</th>)}</tr></thead><tbody>{Object.entries(report.scores).map(([k,v])=><tr key={k} className="border-t border-slate-700"><td className="p-2">{k}</td>{[v.n,fmt(v.baselineMAE),fmt(v.variantMAE),fmt(v.baselineRMSE),fmt(v.variantRMSE)].map((x,i)=><td key={i} className="p-2 tabular-nums">{x}</td>)}</tr>)}</tbody></table></div>:<p className="text-sm">No comparative results yet.</p>}</section>
   <section className="space-y-3"><h2 className="text-xl font-semibold">Frozen observations</h2><nav className="flex flex-wrap gap-3 text-sm" aria-label="Metric filter">{["all",...metrics].map(m=><a key={m} className="sp-nav-link" aria-current={selected===m?"page":undefined} href={"?day="+a.day+"&metric="+m}>{m}</a>)}</nav><p className="text-xs text-slate-400">{rows.length} observations · NBA player IDs shown where names are not available.</p><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Player / team","Metric","Baseline","V3","Expected min","Lineup evidence","Injury context"].map(x=><th className="p-2" key={x}>{x}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={JSON.stringify([r.eventId,r.playerId,r.metric])} className="border-t border-slate-700"><td className="p-2">{r.playerId} · {r.team}<p className="text-xs text-slate-400">{r.startsAt}</p></td><td className="p-2">{r.metric}</td><td className="p-2 tabular-nums">{fmt(r.baseline)}</td><td className="p-2 tabular-nums">{fmt(r.estimate)}</td><td className="p-2">{r.expectedMinutes===null?"Unknown":fmt(r.expectedMinutes)}</td><td className="p-2">{r.lineup.role}<p className="text-xs">{r.lineup.recency}</p></td><td className="p-2"><details><summary>Own: {r.injuries.ownStatus} · {r.injuries.teammates.filter(t=>t.status==="out").length} reported out</summary>{r.injuries.teammates.map((t,i)=><p key={i} className="text-xs">{t.playerId}: {t.status} {t.reportAt??""}</p>)}</details></td></tr>)}</tbody></table></div></section>
  </>}
 </main>;
}
