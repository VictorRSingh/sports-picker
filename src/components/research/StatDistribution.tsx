import {finite,formatNumber,objectMap} from "@/lib/researchPresentation";
import {trend} from "@/lib/researchTrends";
export default function StatDistribution({value}:{value:unknown}){
 const m=objectMap(value),s=objectMap(m.season);
 const bounds=[s.min,s.p25,s.median,s.p75,s.max];
 const complete=bounds.every(finite)&&bounds.every((v,i)=>i===0||(v as number)>=(bounds[i-1] as number));
 const scale=(v:number)=>((v-(s.min as number))/((s.max as number)-(s.min as number)||1))*100;
 return <div className="mt-3 rounded-lg border border-slate-700/70 bg-slate-950/25 p-3">
 <h5 className="text-xs font-semibold text-slate-300">Season distribution</h5>
 <div className="mt-2 grid grid-cols-3 gap-2 text-xs"><div><p className="text-slate-400">Median</p><p className="font-semibold tabular-nums">{formatNumber(s.median)}</p></div><div><p className="text-slate-400">Std. dev.</p><p className="font-semibold tabular-nums">{formatNumber(s.sd)}</p></div><div><p className="text-slate-400">Sample</p><p className="font-semibold tabular-nums">{formatNumber(s.n)}</p></div></div>
 {complete&&finite(s.min)&&finite(s.max)&&s.max>s.min&&<div className="mt-3"><div className="relative h-4 rounded bg-slate-800" aria-hidden="true"><div className="absolute top-1 h-2 rounded bg-blue-400/60" style={{left:scale(s.p25 as number)+"%",width:(scale(s.p75 as number)-scale(s.p25 as number))+"%"}}/><div className="absolute top-0 h-4 w-0.5 bg-blue-100" style={{left:scale(s.median as number)+"%"}}/></div><div className="mt-1 flex justify-between text-[11px] text-slate-400"><span>Min {formatNumber(s.min)}</span><span>Max {formatNumber(s.max)}</span></div><p className="mt-1 text-[11px] text-slate-400">Middle 50%: {formatNumber(s.p25)}–{formatNumber(s.p75)} · marker = median</p></div>}
 <p className="mt-2 text-xs text-slate-400">{trend(value)}</p>
 </div>
}
