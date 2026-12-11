import Link from "next/link";
import {notFound} from "next/navigation";
import {loadDiagnostics,type Diagnostics,type Score,type Historical,type Task} from "@/lib/modelDiagnostics";
import {metricLabel} from "@/lib/researchPresentation";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const number=(v:number)=>v.toLocaleString("en-CA");
const fixed=(v:number|null)=>v===null?"—":v.toFixed(4);
const pct=(v:number|null)=>v===null?"—":(v*100).toFixed(1)+"%";
const dateTime=(v:string)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto",dateStyle:"medium",timeStyle:"short"}).format(new Date(v))+" ET";
const names:Record<string,string>={baseline:"Statistical baseline",logistic:"Logistic",logistic_platt:"Calibrated logistic",boosted:"Gradient boosting",boosted_platt:"Calibrated boosting"};
function Reliability({score}:{score:Score}){
 return <div className="rounded-xl border border-slate-700/70 bg-slate-950/40 p-4">
 <p className="text-xs font-semibold text-slate-300">Reliability · observed vs predicted</p>
 {!score.n?<div className="grid min-h-32 place-items-center text-sm text-slate-400">Awaiting observations</div>:<>
 <svg viewBox="0 0 260 150" className="mt-3 w-full max-h-48" role="img" aria-label="Calibration chart comparing predicted probability with observed frequency">
 <path d="M30 10V125H250" stroke="#64748b" fill="none"/>
 {[0,.25,.5,.75,1].map(v=><g key={v}><line x1="30" x2="250" y1={125-115*v} y2={125-115*v} stroke="#334155" strokeDasharray="3 4"/><text x="25" y={129-115*v} textAnchor="end" fontSize="9" fill="#94a3b8">{v*100}</text><text x={30+220*v} y="139" textAnchor="middle" fontSize="9" fill="#94a3b8">{v*100}</text></g>)}
 <path d="M30 125L250 10" stroke="#64748b" strokeDasharray="5 4"/>
 {score.bins.map(b=><circle key={b.bin} cx={30+220*b.mean_prediction} cy={125-115*b.observed_fraction} r={Math.min(6,2+Math.sqrt(b.n)/7)} fill="#60a5fa"><title>{number(b.n)} observations: predicted {pct(b.mean_prediction)}, observed {pct(b.observed_fraction)}</title></circle>)}
 </svg><p className="text-[11px] leading-relaxed text-slate-400">Dashed line = perfect calibration. Points summarize probability bins, not individual forecasts.</p></>}
 </div>
}
function MetricCard({item,trial}:{item:Historical;trial?:Task}){
 const baseline=item.scores.baseline, candidate=item.scores.logistic_platt;
 const delta=baseline.brier===null||candidate.brier===null||baseline.brier===0?null:(baseline.brier-candidate.brier)/baseline.brier;
 return <article className="rounded-2xl border border-slate-700/70 bg-[#121d2e] p-4 sm:p-5">
 <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-[11px] uppercase tracking-widest text-slate-400">{item.league} · historical evaluation</p><h3 className="mt-1 text-lg font-semibold">{metricLabel(item.metric)}</h3></div><span className="rounded-md bg-slate-800 px-2 py-1 text-xs text-slate-300">{number(item.holdout_n)} observations</span></div>
 <dl className="my-4 grid grid-cols-2 gap-2">
 <div className="rounded-xl bg-slate-950/35 p-3"><dt className="text-xs text-slate-400">Baseline Brier</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{fixed(baseline.brier)}</dd></div>
 <div className="rounded-xl bg-slate-950/35 p-3"><dt className="text-xs text-slate-400">Candidate Brier</dt><dd className="mt-1 text-xl font-semibold tabular-nums">{fixed(candidate.brier)}</dd></div></dl>
 <p className="text-xs text-slate-300">{delta===null?"Comparison unavailable":(delta>=0?"+":"")+(delta*100).toFixed(2)+"% Brier improvement vs baseline"} · lower Brier is better</p>
 <Reliability score={candidate}/>
 <details className="mt-3 rounded-lg border border-slate-700/70 p-3"><summary className="cursor-pointer text-xs font-semibold">All tested models</summary><div className="mt-2 overflow-x-auto"><table className="w-full min-w-[260px] text-left text-xs tabular-nums"><thead className="text-slate-400"><tr><th className="py-2">Model</th><th>Brier</th><th>ECE</th><th>Log loss</th></tr></thead><tbody>{Object.entries(item.scores).map(([k,s])=><tr key={k} className="border-t border-slate-700/50"><td className="py-2 pr-2">{names[k]}</td><td>{fixed(s.brier)}</td><td>{pct(s.ece)}</td><td>{fixed(s.log_loss)}</td></tr>)}</tbody></table></div><p className="mt-2 text-xs text-slate-400">Training {number(item.train_n)} · calibration {number(item.calibration_n)} · holdout {number(item.holdout_games)} games.</p></details>
 <div className="mt-4 border-t border-slate-700/70 pt-3"><p className="text-xs font-semibold text-slate-300">Prospective trial</p><p className="mt-1 text-sm">{trial?number(trial.scored)+" / "+number(trial.enrolled)+" scored":"No forecasts enrolled yet"}</p>{trial&&<><p className="mt-1 text-xs text-slate-400">{Object.entries(trial.states).map(([k,v])=>number(v)+" "+k.replaceAll("_"," ")).join(" · ")}</p>{trial.scored>0&&<div className="mt-3"><p className="mb-2 text-xs text-slate-300">Trial candidate Brier: {fixed(trial.scores.logistic_platt.brier)} · ECE: {pct(trial.scores.logistic_platt.ece)}</p><Reliability score={trial.scores.logistic_platt}/>{trial.interval&&<p className="mt-2 text-xs text-slate-400">Event-clustered Brier improvement interval: {fixed(trial.interval.low)} to {fixed(trial.interval.high)}; repeated-player dependence remains.</p>}</div>}</>}</div>
 </article>
}
export default async function Models({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 if(process.env.SPORTS_RESEARCH_PRIVATE_PREVIEW!=="1")notFound();
 const q=await searchParams;const league=q.league==="NFL"?"NFL":"NBA";
 let d:Diagnostics;try{d=await loadDiagnostics();}catch{return <section className="dashboard-panel p-6"><h1 className="text-2xl font-bold">Model lab</h1><p className="mt-3 theme-muted">The private aggregate diagnostics export is not available or failed validation. No predictions are enabled.</p><Link className="mt-4 inline-block text-sm underline" href="/research-preview">Back to matchups</Link></section>;}
 const progress=d.enrolled?d.scored/d.enrolled:0;
 const age=Date.now()-Date.parse(d.audit_at);const stale=age<0||age>36*3600000;
 return <div className="space-y-5 pb-8">
 <header className="rounded-2xl border border-[#394d73] bg-gradient-to-br from-[#1d3153] via-[#172235] to-[#111827] p-5 sm:p-8"><div className="flex flex-wrap items-center gap-2 text-xs text-blue-200"><span className="rounded-md border border-blue-400/30 bg-blue-400/10 px-2 py-1 font-semibold uppercase tracking-wider">Research lab</span><span>Private preview</span></div><h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">Model performance</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">Follow the frozen model trial, inspect historical evaluation, and compare observed outcomes. Experimental predictions are not available to users.</p><p className="mt-3 text-xs text-slate-400">Audit {dateTime(d.audit_at)} · {stale?"Stale or future timestamp":"Recent audit"} · Trial {d.trial_start} – {d.trial_end}</p></header>
 <section aria-label="Trial totals" className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[{label:"Enrolled forecasts",value:number(d.enrolled)},{label:"Scored outcomes",value:number(d.scored)},{label:"Captured games",value:number(d.distinct_games)},{label:"Categories tested",value:number(d.historical.length)}].map(x=><div key={x.label} className="rounded-2xl border border-slate-700/70 bg-[#121d2e] p-4 sm:p-5"><p className="text-xs text-slate-400">{x.label}</p><p className="mt-2 text-2xl font-bold tabular-nums sm:text-3xl">{x.value}</p></div>)}</section>
 <section className="rounded-2xl border border-slate-700/70 bg-[#121d2e] p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold">Prospective evaluation</h2><p className="mt-1 text-xs text-slate-400">Frozen candidate: calibrated logistic · {number(d.days.length)} captured days</p></div><span className="text-sm tabular-nums">{pct(progress)} scored</span></div><div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-800" role="progressbar" aria-label="Scored forecasts" aria-valuenow={Math.round(progress*100)} aria-valuemin={0} aria-valuemax={100}><div className="h-full rounded-full bg-blue-400" style={{width:progress*100+"%"}}/></div><p className="mt-3 text-xs leading-relaxed text-slate-400">{number(d.enrolled-d.scored)} observations not scored; pending and unresolved records remain in the denominator.</p></section>
 <section className="rounded-xl border border-amber-500/25 bg-amber-950/15 p-4"><h2 className="text-sm font-semibold text-amber-200">Validation remains incomplete</h2><ul className="mt-2 space-y-1 text-xs leading-relaxed text-slate-300">{d.blockers.map(b=><li key={b}>• {b}</li>)}</ul><p className="mt-2 text-xs text-slate-400">Historical improvements do not establish future accuracy or profitability. No live forecast percentages are published.</p></section>
 <section><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-semibold">Category breakdown</h2><p className="mt-1 text-xs text-slate-400">Historical holdout · separate from future trial</p></div><nav aria-label="Model league" className="flex gap-1 rounded-lg border border-slate-700 bg-slate-900 p-1">{["NBA","NFL"].map(l=><Link key={l} href={"/research-preview/models?league="+l} aria-current={league===l?"page":undefined} className={"rounded-md px-5 py-2 text-sm font-semibold "+(league===l?"bg-blue-500/20 text-blue-200":"text-slate-400 hover:text-white")}>{l}</Link>)}</nav></div><div className="grid gap-4 lg:grid-cols-2">{d.historical.filter(h=>h.league===league).map(h=><MetricCard key={h.metric} item={h} trial={d.tasks.find(t=>t.league===league&&t.metric===h.metric)}/>)}</div></section>
 <p className="text-xs leading-relaxed text-slate-400">Training snapshot: {dateTime(d.training_at)}. Synthetic half-point targets conditional on observed participation; not actual bookmaker odds. ECE = expected calibration error.</p>
 </div>
}
