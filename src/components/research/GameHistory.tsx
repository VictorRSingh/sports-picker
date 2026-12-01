import {finite,formatNumber,objectMap,metricLabel} from "@/lib/researchPresentation";
export default function GameHistory({metric,history}:{metric:string;history:unknown}){
 const rows=Array.isArray(history)?history.map(objectMap).slice(-15):[];
 const values=rows.map(r=>objectMap(r.metrics)[metric]).filter(finite);
 const lo=Math.min(0,...values),hi=Math.max(0,...values),range=hi-lo||1;
 return <div className="mt-4 border-t theme-border pt-3"><h5 className="text-xs font-semibold">Recent observed appearances · {metricLabel(metric)}</h5><p className="text-xs theme-muted mb-2">Oldest to newest. Missing observations are not zero.</p>
 <div className="flex items-stretch gap-1 h-24" role="img" aria-label={rows.map(r=>String(r.date)+": "+formatNumber(objectMap(r.metrics)[metric])).join("; ")||"No observations"}>{rows.map((r,i)=>{const v=objectMap(r.metrics)[metric];return <div key={i} className="flex-1 min-w-0 relative theme-bg rounded" title={String(r.date)+" · "+String(r.team)+" · "+formatNumber(v)}><div className="absolute w-full border-t border-slate-500" style={{top:hi/range*100+"%"}}/>{finite(v)&&<div className="absolute w-full bg-slate-400 rounded-sm" style={{top:(hi-Math.max(0,v))/range*100+"%",height:Math.abs(v)/range*100+"%"}}/>}</div>})}</div>
 <details className="mt-2 text-xs"><summary className="cursor-pointer theme-muted">View dated observations</summary><div className="mt-2 space-y-1">{rows.map((r,i)=><div key={i} className="flex justify-between gap-2"><span>{String(r.date)} · {String(r.team)}</span><strong>{formatNumber(objectMap(r.metrics)[metric])}</strong></div>)}</div></details></div>
}
