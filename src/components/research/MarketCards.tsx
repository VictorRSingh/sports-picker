import Link from "next/link";
import LineComparison from "@/components/research/LineComparison";
import {finite,formatNumber,metricLabel,objectMap} from "@/lib/researchPresentation";
import {windows} from "@/lib/researchTrends";
import {groupMarkets,recentCounts,MarketQuote} from "@/lib/researchMarketCards";

const books:Record<string,string>={draftkings:"DraftKings",fanduel:"FanDuel",betmgm:"BetMGM",betrivers:"BetRivers",bovada:"Bovada"};
const marketLink=(q:Record<string,string>)=>"/research-preview/prices?"+new URLSearchParams(q)+"#market-cards";
function Spark({values}:{values:unknown[]}){
 const valid=values.filter(finite),lo=Math.min(0,...valid),hi=Math.max(0,...valid),range=hi-lo||1;
 if(!valid.length)return <p className="text-xs theme-muted py-5">No observed values</p>;
 return <div className="flex h-16 gap-1 items-stretch" role="img" aria-label={"Historical observations, oldest to newest: "+values.map(formatNumber).join(", ")}>{values.map((v,i)=><div key={i} title={formatNumber(v)} className="flex-1 min-w-0 relative rounded-sm theme-bg"><div className="absolute w-full border-t border-slate-500" style={{top:hi/range*100+"%"}}/>{finite(v)&&<div className="absolute w-full bg-slate-400 rounded-sm" style={{top:(hi-Math.max(0,v))/range*100+"%",height:Math.abs(v)/range*100+"%"}}/>}</div>)}</div>
}
export default function MarketCards({quotes,contexts,league,event,search,metric,player,page}:{quotes:MarketQuote[];contexts:Record<string,unknown>[];league:string;event:string;search:string;metric:string;player:string;page:string}){
 const groups=groupMarkets(quotes),metrics=[...new Set(groups.map(g=>g.metric))].sort((a,b)=>metricLabel(a).localeCompare(metricLabel(b)));
 const selectedMetric=metrics.includes(metric)?metric:"";
 const filtered=groups.filter(g=>!selectedMetric||g.metric===selectedMetric);
 const pageSize=9,count=Math.max(1,Math.ceil(filtered.length/pageSize)),current=/^\d{1,4}$/.test(page)?Math.max(1,Math.min(count,Number(page))):1;
 const base={league,event,search,player};
 return <section id="market-cards" className="mt-4 space-y-3 scroll-mt-24" aria-label="Matchup market overview">
 <div className="flex flex-wrap justify-between items-center gap-2"><h3 className="text-lg font-semibold">Market overview</h3><span className="text-xs theme-muted">{filtered.length} player-stat groups · alphabetical</span></div>
 <p className="text-xs theme-muted">Historical observations, not recommended picks. No verified confidence scores or rankings. Prices are saved snapshots, not live offers.</p>
 <div className="flex flex-wrap gap-2" aria-label="Statistic filters">{["",...metrics].map(m=><Link key={m} aria-current={m===selectedMetric?"true":undefined} href={marketLink({...base,metric:m})} className={"text-xs rounded-full border theme-border px-3 py-2 "+(m===selectedMetric?"theme-accent-soft-bg font-semibold":"theme-hover-surface")}>{m?metricLabel(m):"All statistics"}</Link>)}</div>
 <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">{filtered.slice((current-1)*pageSize,current*pageSize).map(g=>{
 const p=contexts.find(c=>c.provider_player_id===g.player),stat=objectMap(objectMap(p?.performance)[g.metric]),[season,prior,recent]=windows(stat);
 const history=Array.isArray(p?.recent_observations)?p.recent_observations.slice(-5).map(r=>objectMap(objectMap(r).metrics)[g.metric]):[];
 const lines=[...new Set(g.quotes.map(r=>r.line))].filter(s=>s.trim()&&Number.isFinite(Number(s))).sort((a,b)=>Number(a)-Number(b));
 return <article key={g.player+"|"+g.metric} className="rounded-xl border theme-border theme-surface-raised p-4 space-y-3 min-w-0">
 <div><h4 className="font-semibold">{g.name}</h4><p className="text-xs theme-muted">{metricLabel(g.metric)} · {g.quotes.length} captured quotes</p></div>
 <div className="grid grid-cols-3 gap-2 text-center">{[season,prior,recent].map(w=><div key={w.label}><p className="text-xs theme-muted">{w.label}</p><p className="text-xl font-semibold tabular-nums">{formatNumber(w.mean)}</p><p className="text-xs theme-muted">n={formatNumber(w.n)}</p></div>)}</div>
 <div><div className="flex justify-between text-xs theme-muted mb-1"><span>Recent appearances</span><span>Oldest → newest</span></div><Spark values={history}/></div>
 <div className="border-t theme-border pt-2"><p className="text-xs theme-muted mb-2">Captured lines · historical counts for recent observations</p>{lines.slice(0,3).map(line=>{const c=recentCounts(history,Number(line));return <div key={line} className="text-xs flex items-center justify-between gap-2 py-1"><strong className="tabular-nums">{line}</strong><span className="theme-muted">{c.n?c.above+" above · "+c.equal+" equal · "+c.below+" below":"No sample"}</span></div>})}{lines.length>3&&<p className="text-xs theme-muted">+{lines.length-3} other captured lines</p>}</div>
 <LineComparison quotes={g.quotes} history={history}/>
 <details className="border-t theme-border pt-2"><summary className="cursor-pointer text-sm font-medium">View all {g.quotes.length} captured quotes</summary><div className="mt-2 space-y-2">{g.quotes.map(r=><div key={r.quote_id} className="text-xs border-b theme-border pb-1"><div className="flex justify-between gap-2"><span>{books[r.bookmaker]??r.bookmaker} · {r.side} {r.line}</span><strong>{r.american_price>0?"+":""}{r.american_price}</strong></div><p className="theme-muted">{r.source_updated_at??"Market timestamp unknown"}</p><details className="mt-1"><summary className="cursor-pointer theme-muted">Research record ID</summary><code className="break-all select-all">{r.quote_id}</code></details></div>)}</div></details>
 <Link className="block text-sm underline" href={"/research-preview/prices?"+new URLSearchParams({league,event,search,player:g.player})+"#player-context"}>Player research</Link>
 </article>})}</div>
 {!filtered.length&&<p className="theme-muted text-sm">No matching market groups.</p>}
 {count>1&&<div className="flex justify-between items-center text-sm"><div>{current>1&&<Link className="underline" href={marketLink({...base,metric:selectedMetric,page:String(current-1)})}>Previous</Link>}</div><span>Page {current} of {count}</span><div>{current<count&&<Link className="underline" href={marketLink({...base,metric:selectedMetric,page:String(current+1)})}>Next</Link>}</div></div>}
 </section>
}
