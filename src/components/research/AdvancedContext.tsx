import {objectMap,formatNumber,metricLabel} from "@/lib/researchPresentation";
const entries=(v:unknown)=>Object.entries(objectMap(v));
const rows=(v:unknown)=>Array.isArray(v)?v.map(objectMap):[];
function Distribution({data}:{data:unknown}){
 const d=objectMap(data);
 return <span className="tabular-nums">{formatNumber(d.mean)} avg · n={formatNumber(d.n)}</span>
}
export function EventContext({data}:{data:unknown}){
 const c=objectMap(data),reports=rows(c.injury_reports),totals=entries(c.opponent_totals),teams=objectMap(c.teams);
 if(!Object.keys(c).length)return null;
 return <section className="rounded-xl border theme-border p-4 mt-4 space-y-4">
 <h3 className="dashboard-heading">Matchup context</h3>
 <details open><summary className="cursor-pointer font-semibold text-sm">Saved injury reports · {reports.length}</summary>
 <p className="text-xs theme-muted mt-2">Fetched {String(c.injury_fetched_at??"unknown")}. Source reports are not a confirmed game roster. Missing reports do not imply health.</p>
 <div className="mt-3 grid sm:grid-cols-2 gap-2">{reports.map((r,i)=><div key={i} className="rounded border theme-border p-2 text-xs"><strong>{String(r.name??"Unidentified player")}</strong> · {String(r.team??"Unknown team")}<p>Reported: {String(r.status??"Unknown")} · Official field: {String(r.official_status??"Unknown")}</p><p className="theme-muted">Source updated {String(r.updated_at??"unknown")}</p>{r.official_game_at!=null&&<p className="theme-muted">Official report game time: {String(r.official_game_at)}</p>}</div>)}</div>
 {!reports.length&&<p className="text-xs theme-muted mt-2">No matching source reports available.</p>}</details>
 <details><summary className="cursor-pointer font-semibold text-sm">Observed opponent player totals</summary><p className="text-xs theme-muted mt-2">Season game aggregates from eligible player rows. Not official team defensive totals or positional defensive rankings; coverage can be incomplete.</p>
 <div className="grid sm:grid-cols-2 gap-3 mt-3">{totals.map(([team,metrics])=><div key={team} className="rounded border theme-border p-3"><h4 className="font-semibold text-sm">{String(teams[team]??team)}</h4>{entries(metrics).map(([m,v])=>{const d=objectMap(v);return <div key={m} className="text-xs py-2 border-b theme-border last:border-0"><div className="flex justify-between gap-2"><span>{metricLabel(m)}</span><Distribution data={d.distribution}/></div><p className="theme-muted mt-1">Excluded groups: {formatNumber(d.excluded_groups)} / {formatNumber(d.game_groups)}</p></div>})}</div>)}</div>
 {rows(c.unmapped_team_names).length>0&&<p className="theme-muted text-xs">Some team identities unresolved.</p>}</details>
 </section>
}
export function PlayerContext({data,teams}:{data:unknown;teams:unknown}){
 const c=objectMap(data),names=objectMap(teams),reports=rows(c.own_reports);
 if(!Object.keys(c).length)return null;
 return <section className="mt-4 space-y-3"><h3 className="dashboard-heading">Advanced player context</h3>
 <div className="rounded-lg border theme-border p-3"><h4 className="font-semibold text-sm">Player availability reports</h4><p className="text-xs theme-muted mt-1">{reports.length?reports.map(r=>String(r.status??"Unknown")+" · "+String(r.team??"Unknown team")).join("; "):"No matching injury report; availability unknown."}</p></div>
 <div className="rounded-lg border theme-border p-3"><h4 className="font-semibold text-sm">Observed workload</h4><p className="theme-muted text-xs mt-1">Recent five versus preceding ten observed appearances; no assumptions about future playing time.</p><div className="grid sm:grid-cols-2 gap-2 mt-2">{entries(c.workload).map(([m,v])=>{const d=objectMap(v);return <div key={m} className="rounded theme-surface-raised p-2 text-xs"><strong>{metricLabel(m)}</strong><p className="mt-1">Recent: <Distribution data={d.recent}/></p><p>Prior: <Distribution data={d.prior}/></p><p className="theme-muted">Difference: {formatNumber(d.mean_delta)}</p></div>})}</div></div>
 <details className="rounded-lg border theme-border p-3" open><summary className="cursor-pointer font-semibold text-sm">Historical games against matchup teams</summary><p className="text-xs theme-muted mt-1">Both teams shown, regardless of current roster assignment. No samples means no observed games, not zero production.</p><div className="grid sm:grid-cols-2 gap-2 mt-2">{entries(c.head_to_head).map(([t,metrics])=><div className="rounded theme-surface-raised p-2 text-xs" key={t}><strong>{String(names[t]??t)}</strong>{entries(metrics).map(([m,d])=><p key={m} className="mt-1">{metricLabel(m)} · <Distribution data={d}/></p>)}</div>)}</div></details>
 <details className="rounded-lg border theme-border p-3"><summary className="cursor-pointer font-semibold text-sm">Historical teammate participation</summary><p className="text-xs theme-muted mt-2">{String(c.teammate_scope??"")}</p>{rows(c.teammate_observations).map((r,i)=><div key={i} className="mt-3 border-t theme-border pt-3"><h5 className="font-semibold text-sm">{String(r.name)} · {String(r.team)}</h5><p className="text-xs theme-muted">Saved report: {String(r.source_status??"unknown")}</p><div className="grid sm:grid-cols-3 gap-2 mt-2">{entries(r.groups).map(([k,v])=>{const g=objectMap(v);return <div key={k} className="rounded theme-surface-raised p-2 text-xs"><strong>{({both_observed:"Both observed",zero_workload:"Teammate zero workload",unknown:"Teammate unknown"} as Record<string,string>)[k]??k}</strong><p className="theme-muted">{formatNumber(g.appearances)} appearances</p>{entries(g.metrics).map(([m,d])=><p key={m}>{metricLabel(m)} · <Distribution data={d}/></p>)}</div>})}</div></div>)}{!rows(c.teammate_observations).length&&<p className="text-xs theme-muted mt-2">No verifiable shared history for the selected injury-listed teammates.</p>}</details>
 </section>
}
