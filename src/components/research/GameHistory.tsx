"use client";
import {useState} from "react";
import {formatNumber,metricLabel} from "@/lib/researchPresentation";
import {historyRows,manualThreshold,summarizeHistory} from "@/lib/researchGameHistory";

export default function GameHistory({metric,history}:{metric:string;history:unknown}){
 const [window,setWindow]=useState<5|10|15>(5);
 const [input,setInput]=useState("");
 const [side,setSide]=useState<"over"|"under">("over");
 const rows=historyRows(history,metric,window),line=manualThreshold(input),s=summarizeHistory(rows,line);
 const values=rows.flatMap(r=>r.value===null?[]:[r.value]);
 const lo=Math.min(0,...values,...(line===null?[]:[line])),hi=Math.max(0,...values,...(line===null?[]:[line])),range=hi-lo||1;
 return <section className="mt-4 space-y-3 border-t border-slate-700/70 pt-4" aria-label={metricLabel(metric)+" game history"}>
 <div className="flex flex-wrap items-center justify-between gap-2"><h5 className="text-sm font-semibold">Recent game history</h5><div className="flex gap-1" aria-label="Historical window">{([5,10,15] as const).map(n=><button type="button" key={n} aria-pressed={n===window} onClick={()=>setWindow(n)} className={"min-h-9 rounded-md border px-3 text-xs "+(n===window?"border-blue-400/70 bg-blue-500/20 text-blue-200":"border-slate-700 text-slate-300")}>L{n}</button>)}</div></div>
 <p className="text-xs text-slate-400">Last {window} observed appearances available in the saved export, oldest to newest. Missing statistic values remain excluded.</p>
 <p className="text-xs text-slate-400">{s.n} valid observations · {s.missing} missing statistic values</p>
 <div className="grid grid-cols-2 gap-2">{(["over","under"] as const).map(v=><button type="button" key={v} aria-pressed={side===v} onClick={()=>setSide(v)} className={"rounded-lg border p-2 text-sm capitalize "+(side===v?"border-blue-400 bg-blue-500/20":"border-slate-700")}>{v}</button>)}</div>
 <label className="block text-xs text-slate-300">Compare a manual line<input type="text" inputMode="decimal" maxLength={8} value={input} onChange={e=>setInput(e.target.value)} placeholder="e.g. 40.5" className="mt-1 block min-h-10 w-full rounded-lg border border-slate-600 bg-slate-950/40 px-3 text-sm"/></label>
 {input.trim()!==""&&line===null&&<p className="text-xs text-amber-200">Enter a whole or half-point threshold.</p>}
 {line!==null&&s.n>0&&<p className="text-base font-bold" aria-live="polite">{side==="over"?s.above:s.below}/{s.n} past observations {side==="over"?"above":"below"} {formatNumber(line)}</p>}
 {line!==null&&<div className="grid grid-cols-3 gap-2 text-center" aria-live="polite">{[{label:"Above",n:s.above},{label:"Equal",n:s.equal},{label:"Below",n:s.below}].map(x=><div key={x.label} className="rounded-lg border border-slate-700 p-2"><p className="text-xs text-slate-400">{x.label}</p><p className="font-bold tabular-nums">{s.n?x.n+"/"+s.n:"—"}</p></div>)}</div>}
 <div className="flex flex-wrap gap-1" aria-label="Observed game results, oldest to newest">{rows.map((r,i)=>{const match=r.value!==null&&line!==null&&(side==="over"?r.value>line:r.value<line);return <span key={i} title={r.date+" · "+r.team} className={"min-w-8 rounded px-1.5 py-1 text-center text-xs tabular-nums "+(match?"bg-emerald-900/60 text-emerald-200":r.value!==null&&line===r.value?"bg-amber-900/60 text-amber-200":"bg-slate-800 text-slate-200")}>{formatNumber(r.value)}</span>})}</div>
 <details className="space-y-3"><summary className="cursor-pointer text-xs text-blue-200">Game chart and detailed statistics</summary>
 <div className="grid grid-cols-3 gap-2">{[{label:"Average",value:s.mean},{label:"Minimum",value:s.min},{label:"Maximum",value:s.max}].map(x=><div key={x.label} className="rounded-lg bg-slate-950/40 p-2"><p className="text-[11px] text-slate-400">{x.label}</p><p className="mt-1 font-semibold tabular-nums">{formatNumber(x.value)}</p></div>)}</div>
 {values.length>0?<div className="relative h-28 flex items-stretch gap-1" role="img" aria-label={rows.map(r=>r.date+": "+formatNumber(r.value)).join("; ")+(line===null?"":"; comparison line "+line)}>{rows.map((r,i)=><div key={i} className="relative flex-1 min-w-0 rounded-sm bg-slate-950/50" title={r.date+" · "+r.team+" · "+formatNumber(r.value)}>
 <div className="absolute w-full border-t border-slate-600" style={{top:hi/range*100+"%"}}/>
 {r.value!==null&&<div className={"absolute w-full rounded-sm "+(line===null?"bg-slate-400":(side==="over"?r.value>line:r.value<line)?"bg-blue-400":r.value===line?"bg-amber-300":"bg-slate-500")} style={{top:(hi-Math.max(0,r.value))/range*100+"%",height:Math.abs(r.value)/range*100+"%"}}/>}
 </div>)}{line!==null&&<div className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-amber-200" style={{top:(hi-line)/range*100+"%"}}/>}</div>:<p className="rounded-lg border border-dashed border-slate-700 p-3 text-xs text-slate-400">No valid observations in this window.</p>}
 <details className="text-xs"><summary className="cursor-pointer font-medium text-blue-200">View dated observations</summary><div className="mt-2 divide-y divide-slate-700/60">{rows.map((r,i)=><div key={i} className="flex justify-between gap-2 py-2"><span>{r.date} · {r.team}</span><span className="tabular-nums font-semibold">{formatNumber(r.value)}{line!==null&&r.value!==null&&<span className="ml-2 font-normal text-slate-400">{r.value>line?"Above":r.value===line?"Equal":"Below"}</span>}</span></div>)}</div></details>
 </details>
 <p className="text-[11px] leading-relaxed text-slate-400">Historical counts, not future probabilities. Equality is not a verified sportsbook settlement. The manual line is not saved or treated as an offer.</p>
 </section>
}
