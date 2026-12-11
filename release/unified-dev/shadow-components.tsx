import "server-only";
import PlayerAvatar from "@/components/research/UnifiedPlayerAvatar";
import {loadProjection} from "@/lib/researchPreview";
import {namesFrom,displayName,gameLabel,filterRows,pageLink,compare,type Query,type DisplayRow,type Score} from "@/lib/unifiedShadowView";
type Row=DisplayRow&{baseline:number;estimate:number;expectedMinutes:number|null;active:boolean;injuries:DisplayRow["injuries"]&{teammates:{playerId:string;status:string;reportAt?:string|null}[]}};
const fmt=(v:number)=>v.toFixed(2);
const label=(s:string)=>s.replaceAll("-"," ").replaceAll("_"," ").replace(/^./,x=>x.toUpperCase());
export async function FrozenExplorer({day,rows,query}:{day:string;rows:Row[];query:Query}){
 let names=new Map<string,string>();try{names=namesFrom((await loadProjection()).events);}catch{}
 const {options,filters,filtered,visible,page,count}=filterRows(rows,query,names);
 const games=new Map(rows.map(r=>[r.eventId,gameLabel(r)]));
 const unique=[...new Set(rows.map(r=>r.playerId))],resolved=unique.filter(id=>names.has(id)).length;
 const field="mt-1 w-full min-w-0 rounded-lg border border-slate-600 bg-slate-950/40 p-2.5 text-sm";
 const labels:Record<string,string>={metric:"Metric",team:"Team",game:"Game",role:"Lineup role",evidence:"Lineup evidence",injury:"Teammate injury context"};
 return <section className="space-y-4">
 <header><h2 className="text-xl font-semibold">Frozen observations</h2><p className="mt-1 text-xs text-slate-400">{resolved} / {unique.length} player identities named from the available research projection. Exact NBA IDs only; missing or conflicting names retain their IDs. Names are display labels, not frozen evidence.</p></header>
 <form method="get" className="space-y-3 rounded-xl border border-slate-700 bg-slate-900/40 p-4">
 <input type="hidden" name="day" value={day}/>
 <label className="block text-xs font-medium">Player name or NBA ID<input className={field} name="player" defaultValue={filters.player} maxLength={120} placeholder="Search player"/></label>
 <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{(Object.keys(options) as (keyof typeof options)[]).map(k=><label key={k} className="block min-w-0 text-xs font-medium">{labels[k]}<select className={field} name={k} defaultValue={filters[k]}><option value="">All</option>{options[k].map(v=><option key={v} value={v}>{k==="game"?games.get(v):k==="injury"?(v==="out"?"Reported teammate out":"No reported out · unknown coverage"):label(v)}</option>)}</select></label>)}</div>
 <div className="flex flex-wrap items-center gap-3"><button type="submit" className="rounded-lg bg-purple-600 px-4 py-2 text-sm font-semibold text-white">Apply filters</button><a className="sp-nav-link" href={"?"+new URLSearchParams({day})}>Reset filters</a><span className="text-xs text-slate-400">{filtered.length} of {rows.length} observations</span></div>
 </form>
 {visible.length?<div className="overflow-x-auto rounded-xl border border-slate-700"><table className="w-full min-w-[720px] text-left text-sm"><thead className="bg-slate-900/60 text-xs text-slate-300"><tr>{["Player / game","Metric","Baseline","V3 estimate","Expected min","Lineup evidence","Injury context"].map(x=><th key={x} scope="col" className="p-3">{x}</th>)}</tr></thead><tbody>{visible.map(r=><tr key={JSON.stringify([r.eventId,r.playerId,r.metric])} className="border-t border-slate-700/70"><td className="p-3"><div className="flex items-center gap-2"><PlayerAvatar id={r.playerId} name={displayName(r.playerId,names)}/><div><strong>{displayName(r.playerId,names)}</strong><p className="text-xs text-slate-400">{r.team} · {gameLabel(r)}</p><p className="text-[10px] text-slate-400">{r.playerId}</p></div></div></td><td className="p-3">{label(r.metric)}</td><td className="p-3 tabular-nums">{fmt(r.baseline)}</td><td className="p-3 tabular-nums">{fmt(r.estimate)}{!r.active&&<p className="text-xs text-slate-400">Fallback</p>}</td><td className="p-3 tabular-nums">{r.expectedMinutes===null?"Unknown":fmt(r.expectedMinutes)}</td><td className="p-3">{label(r.lineup.role)}<p className="text-xs text-slate-400">{label(r.lineup.recency)}</p></td><td className="p-3"><details><summary className="cursor-pointer text-xs">Own: {r.injuries.ownStatus} · {r.injuries.teammates.filter(t=>t.status==="out").length} reported out</summary>{r.injuries.teammates.map((t,i)=><p key={i} className="mt-1 text-xs">{displayName(t.playerId,names)}: {t.status}</p>)}<p className="mt-1 text-xs text-slate-400">Missing reports are unknown.</p></details></td></tr>)}</tbody></table></div>:<p role="status" className="rounded-lg border border-slate-700 p-4 text-sm">No observations match these filters.</p>}
 <nav aria-label="Observation pages" className="flex items-center justify-between gap-2">{page>1?<a className="sp-nav-link" href={pageLink(day,filters,page-1)}>Previous</a>:<span/>}<span className="text-xs text-slate-400">Page {page} / {count}</span>{page<count?<a className="sp-nav-link" href={pageLink(day,filters,page+1)}>Next</a>:<span/>}</nav>
 </section>;
}
export function PairedCharts({scores,metrics,settled}:{scores:Record<string,Score>|null;metrics:string[];settled:number}){
 const rows=metrics.flatMap(m=>scores?.[m]&&scores[m].n>0?[{metric:m,score:scores[m]}]:[]);
 return <section className="space-y-3 rounded-xl border border-slate-700 p-4">
 <h2 className="text-xl font-semibold">Comparative performance</h2>
 <p className="text-xs text-slate-400">Validated settlement only · {settled} paired observations across the selected date. Lower error is better. Charts are independent of the observation filters; each metric and error type has its own scale.</p>
 {!rows.length?<div role="status" className="rounded-lg bg-slate-900/50 p-5 text-sm text-slate-300">Awaiting paired settlement results. No chart values are available yet.</div>:<>
 <div className="flex gap-4 text-xs"><span><i className="mr-1 inline-block h-2 w-3 rounded bg-slate-400"/>Baseline</span><span><i className="mr-1 inline-block h-2 w-3 rounded bg-purple-400"/>V3</span></div>
 <div className="grid gap-3 sm:grid-cols-2">{rows.map(({metric,score})=><article key={metric} className="rounded-lg border border-slate-700 bg-slate-900/30 p-3"><h3 className="font-semibold">{label(metric)}</h3><p className="text-xs text-slate-400">N = {score.n} · workload active {score.active}</p>{([{name:"MAE",b:score.baselineMAE,v:score.variantMAE},{name:"RMSE",b:score.baselineRMSE,v:score.variantRMSE}]).map(({name,b,v})=>{const c=compare(b,v);return <div key={name} className="mt-3 space-y-1"><p className="text-xs font-semibold">{name} · {c.improvement===null?"Relative change unavailable":Math.abs(c.improvement).toFixed(2)+"% "+(c.improvement>0?"lower":c.improvement<0?"higher":"change")}</p>{[{name:"Baseline",v:b,w:c.baselineWidth,color:"bg-slate-400"},{name:"V3",v,w:c.variantWidth,color:"bg-purple-400"}].map(x=><div key={x.name} className="grid grid-cols-[60px_1fr_48px] items-center gap-2 text-xs"><span>{x.name}</span><div className="h-2 rounded bg-slate-800" aria-hidden="true"><div className={"h-2 rounded "+x.color} style={{width:x.w+"%"}}/></div><span className="text-right tabular-nums">{fmt(x.v)}</span></div>)}</div>})}</article>)}</div>
 <p className="text-xs text-slate-400">MAE = mean absolute error; RMSE = root mean squared error. These are paired descriptive measurements, not proof of predictive advantage or profitability.</p></>}
 </section>;
}
