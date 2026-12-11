import {finite,formatNumber,metricLabel,objectMap} from "@/lib/researchPresentation";
import {windows} from "@/lib/researchTrends";

function Compare({recent,prior}:{recent:unknown;prior:unknown}){
 const r=objectMap(recent),p=objectMap(prior);
 if(!finite(r.mean)||!finite(p.mean)||!finite(r.n)||!finite(p.n)||r.n<3||p.n<3)return <span className="theme-muted text-xs">Insufficient sample</span>;
 const d=Number((r.mean-p.mean).toFixed(2));
 return <span className="font-medium tabular-nums text-sm" aria-label={d===0?"No change":(d>0?"Increase of ":"Decrease of ")+formatNumber(Math.abs(d))}>{d>0?"↑ +":d<0?"↓ −":"↔ "}{formatNumber(Math.abs(d))}</span>
}
export default function EvidenceSummary({summary,player,name}:{summary:Record<string,unknown>;player:unknown;name:string}){
 const p=objectMap(player),stats=Object.entries(objectMap(p.performance)),advanced=objectMap(p.advanced),work=objectMap(advanced.workload);
 const workloadKeys=["minutes","offensive_snaps","targets","carries"].filter(k=>Object.keys(objectMap(work[k])).length>0);
 return <section className="rounded-xl border theme-border p-4 sm:p-5 my-4 space-y-4" aria-label="Verified research summary">
 <div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="font-semibold text-base">Local gateway · verified evidence summary</h3><p className="text-sm theme-muted mt-1">{name} · historical observations</p></div><span className="rounded-full border theme-border px-2.5 py-1 text-xs theme-muted">Descriptive only</span></div>
 <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
 {stats.map(([metric,v])=>{const [season,prior,recent]=windows(v);const m=objectMap(v);return <article key={metric} className="rounded-lg theme-surface-raised border theme-border p-3">
 <h4 className="font-medium text-sm">{metricLabel(metric)}</h4>
 <div className="flex items-end justify-between gap-3 mt-2"><div><p className="text-xs theme-muted">Recent 5 average</p><p className="text-2xl font-semibold tabular-nums">{formatNumber(recent.mean)}</p><p className="text-xs theme-muted">n={formatNumber(recent.n)}</p></div><div className="text-right"><p className="text-xs theme-muted">vs. prior 10</p><Compare recent={objectMap(m.last_five_appearances)} prior={objectMap(m.preceding_ten_appearances)}/></div></div>
 <dl className="grid grid-cols-2 gap-3 border-t theme-border pt-2 mt-3 text-sm"><div><dt className="text-xs theme-muted">Season · n={formatNumber(season.n)}</dt><dd className="font-medium tabular-nums">{formatNumber(season.mean)}</dd></div><div><dt className="text-xs theme-muted">Prior 10 · n={formatNumber(prior.n)}</dt><dd className="font-medium tabular-nums">{formatNumber(prior.mean)}</dd></div></dl>
 </article>})}
 </div>
 {workloadKeys.length>0&&<div><h4 className="text-sm font-semibold mb-2">Workload comparison</h4><div className="grid grid-cols-1 sm:grid-cols-2 gap-2">{workloadKeys.map(key=>{const w=objectMap(work[key]),r=objectMap(w.recent),prior=objectMap(w.prior);return <div key={key} className="rounded-lg border theme-border px-3 py-2"><div className="flex items-center justify-between gap-2"><span className="text-sm font-medium">{metricLabel(key)}</span><Compare recent={r} prior={prior}/></div><div className="text-xs theme-muted mt-1">Recent {formatNumber(r.mean)} (n={formatNumber(r.n)}) · Prior {formatNumber(prior.mean)} (n={formatNumber(prior.n)})</div></div>})}</div></div>}
 <div className="rounded-lg theme-surface-raised px-3 py-2 text-xs theme-muted"><strong className="font-semibold">Availability:</strong> Current team and participation unverified. Trends describe past observations, not predicted performance.</div>
 <details className="border-t theme-border pt-3"><summary className="cursor-pointer text-sm font-medium">Full verified evidence</summary><p className="text-xs theme-muted mt-2">Generated {String(summary.generated_at??"unknown")} · deterministic output. Unreviewed AI drafts are not displayed.</p><p className="text-sm whitespace-pre-line mt-2">{String(summary.analysis??"")}</p></details>
 </section>
}
