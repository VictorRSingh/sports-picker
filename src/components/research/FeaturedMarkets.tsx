"use client";
import {useState} from "react";
import Link from "next/link";
import {finite,formatNumber,metricLabel,objectMap} from "@/lib/researchPresentation";
import {windows} from "@/lib/researchTrends";
import {groupMarkets,MarketQuote,recentCounts} from "@/lib/researchMarketCards";

const books:Record<string,string>={draftkings:"DraftKings",fanduel:"FanDuel",betmgm:"BetMGM",betrivers:"BetRivers",bovada:"Bovada"};
const price=(v:number)=>v>0?"+"+v:String(v);
function MiniChart({values,line}:{values:unknown[];line:number}){
 const valid=values.filter(finite),lo=Math.min(0,line,...valid),hi=Math.max(0,line,...valid),range=hi-lo||1;
 return <div className="relative h-12 flex gap-1 items-stretch" role="img" aria-label={"Historical observations: "+values.map(formatNumber).join(", ")+"; captured line "+line}>
 {values.map((v,i)=><div key={i} className="relative flex-1 rounded-sm bg-slate-950/50" title={formatNumber(v)}>{finite(v)&&<div className="absolute w-full rounded-sm bg-violet-400/70" style={{top:(hi-Math.max(0,v))/range*100+"%",height:Math.abs(v)/range*100+"%"}}/>}</div>)}
 <div className="absolute left-0 right-0 border-t border-dashed border-slate-300 pointer-events-none" style={{top:(hi-line)/range*100+"%"}}/>
 </div>
}
type Saved={id:string;name:string;metric:string;line:string;book:string};
export default function FeaturedMarkets({quotes,contexts,league,event,away,home}:{quotes:MarketQuote[];contexts:Record<string,unknown>[];league:string;event:string;away:string;home:string}){
 const [saved,setSaved]=useState<Saved[]>([]);
 const [metric,setMetric]=useState("");
 const [limit,setLimit]=useState(8);
 const groups=groupMarkets(quotes);
 const metrics=[...new Set(groups.map(g=>g.metric))].sort((a,b)=>metricLabel(a).localeCompare(metricLabel(b)));
 const visible=groups.filter(g=>!metric||g.metric===metric);
 const cards=visible.slice(0,limit);
 const teamCounts=new Map<string,Set<string>>();
 const players=new Set(quotes.map(q=>q.player_id).filter(Boolean));
 for(const p of contexts){
   if(!players.has(String(p.provider_player_id)))continue;
   const team=typeof p.last_observed_team==="string"?p.last_observed_team:"Unknown";
   const set=teamCounts.get(team)??new Set<string>();set.add(String(p.provider_player_id));teamCounts.set(team,set);
 }
 const assigned=[...teamCounts].filter(([team])=>team!=="Unknown");
 return <section className="space-y-4" aria-label="Matchup market research">
 <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="text-2xl sm:text-3xl font-bold tracking-tight">Picks &amp; market research</h2><p className="text-sm text-slate-400 mt-1">No validated picks yet. Browse captured markets and their supporting research.</p></div><span className="rounded-full border border-violet-400/30 bg-violet-500/10 px-3 py-1 text-xs text-violet-200">Validation pending</span></div>
 <div className="flex flex-wrap gap-2">{["",...metrics].map(m=><button key={m} type="button" aria-pressed={metric===m} onClick={()=>{setMetric(m);setLimit(8)}} className={"rounded-full border px-3 py-1.5 text-xs "+(m===metric?"border-violet-400 bg-violet-600/30 text-violet-100":"border-slate-700 text-slate-300 hover:bg-slate-800")}>{m?metricLabel(m):"All statistics"}</button>)}</div>
 <div className="grid gap-4 lg:grid-cols-[minmax(0,2.2fr)_minmax(240px,1fr)] items-start">
 <div className="grid gap-3 sm:grid-cols-2">{cards.map(g=>{
  const p=contexts.find(c=>c.provider_player_id===g.player);
  const stats=objectMap(objectMap(p?.performance)[g.metric]);
  const [season,,recent]=windows(stats);
  const history=Array.isArray(p?.recent_observations)?p.recent_observations.slice(-5).map(r=>objectMap(objectMap(r).metrics)[g.metric]):[];
  const q=[...g.quotes].sort((a,b)=>a.bookmaker.localeCompare(b.bookmaker)||Number(a.line)-Number(b.line)||a.side.localeCompare(b.side))[0];
  const opposite=g.quotes.find(r=>r.bookmaker===q.bookmaker&&r.line===q.line&&r.side!==q.side);
  const id=g.player+"|"+g.metric+"|"+q.line+"|"+q.bookmaker,active=saved.some(x=>x.id===id);
  const count=recentCounts(history,Number(q.line));
  const initials=g.name.split(/\s+/).slice(0,2).map(v=>v[0]).join("");
  return <article key={g.player+"|"+g.metric} className="rounded-xl border border-slate-700 bg-gradient-to-br from-[#202635] to-[#141925] p-4 min-w-0 shadow-md space-y-3">
   <div className="flex items-center gap-3"><div aria-hidden="true" className="rounded-full w-12 h-12 shrink-0 grid place-items-center bg-slate-700 text-lg font-bold text-slate-200">{initials}</div><div className="min-w-0 flex-1"><h3 className="font-bold text-base leading-tight">{g.name}</h3><p className="text-xs text-slate-400 mt-1">{p?.last_observed_team?String(p.last_observed_team)+" · last observed team":"Team unverified"}</p></div></div>
   <div className="grid grid-cols-[1fr_auto] gap-3 border-y border-slate-700/80 py-3"><div><p className="text-sm text-slate-300">{metricLabel(g.metric)}</p><p className="text-2xl font-bold text-violet-200 tabular-nums">{q.line}</p><p className="text-xs text-slate-400">Captured line</p></div><div className="rounded-lg bg-slate-950/40 border border-slate-700 p-2 text-right"><p className="text-xs text-slate-400">{books[q.bookmaker]??q.bookmaker}</p>{[q,opposite].filter((x):x is MarketQuote=>!!x).sort((a,b)=>a.side.localeCompare(b.side)).map(x=><p key={x.quote_id} className="text-sm font-semibold capitalize">{x.side} {price(x.american_price)}</p>)}</div></div>
   <div className="rounded-lg border border-slate-700 p-3 space-y-2"><div className="flex justify-between items-center gap-2"><span className="font-semibold text-sm">Recommended side</span><span className="text-xs text-slate-400">No pick</span></div><div className="flex justify-between items-center gap-2"><span className="text-xs text-slate-300">Predicted probability</span><span className="text-sm font-semibold tabular-nums">—</span></div><div className="text-xs text-slate-400">Historical frequency · last five appearances</div>{count.n>0?<><div className="flex justify-between gap-2 text-xs tabular-nums"><span>Above {Math.round(100*count.above/count.n)}%</span>{count.equal>0&&<span>Equal {Math.round(100*count.equal/count.n)}%</span>}<span>Below {Math.round(100*count.below/count.n)}%</span></div><div className="h-2 flex overflow-hidden rounded-full bg-slate-700" role="img" aria-label={count.above+" above, "+count.equal+" equal, "+count.below+" below, out of "+count.n}>{count.above>0&&<div className="bg-violet-400" style={{width:100*count.above/count.n+"%"}}/>}{count.equal>0&&<div className="bg-slate-400" style={{width:100*count.equal/count.n+"%"}}/>}{count.below>0&&<div className="bg-slate-500" style={{width:100*count.below/count.n+"%"}}/>}</div><p className="text-[11px] text-slate-400">n={count.n} · not a predicted probability</p></>:<p className="text-xs text-slate-400">No observed sample</p>}</div><div className="grid grid-cols-[1fr_100px] gap-3 items-center"><p className="text-xs text-slate-300 leading-relaxed">{recent.mean!==null?<>Recent avg <strong>{formatNumber(recent.mean)}</strong> · Season <strong>{formatNumber(season.mean)}</strong></>:"Historical data unavailable"}{count.n>0&&<span className="block text-slate-400">{count.above}/{count.n} above · {count.below}/{count.n} below{count.equal? " · "+count.equal+" equal":""}</span>}</p><MiniChart values={history} line={Number(q.line)}/></div>
   <div className="grid grid-cols-2 gap-2"><button type="button" aria-pressed={active} onClick={()=>setSaved(old=>active?old.filter(x=>x.id!==id):[...old,{id,name:g.name,metric:g.metric,line:q.line,book:books[q.bookmaker]??q.bookmaker}])} className="rounded-lg bg-violet-700 hover:bg-violet-600 px-2 py-2 text-xs font-semibold">{active?"✓ Added":"＋ Add to shortlist"}</button><Link className="rounded-lg border border-slate-600 hover:bg-slate-800 text-center px-2 py-2 text-xs font-semibold" href={"/research-preview/prices?"+new URLSearchParams({league,event,player:g.player})+"#player-context"}>View analysis →</Link></div>
  </article>
 })}{visible.length>cards.length&&<button type="button" onClick={()=>setLimit(n=>n+8)} className="sm:col-span-2 rounded-lg border border-slate-600 p-3 text-sm font-medium">Show more markets ({visible.length-cards.length} remaining)</button>}{!cards.length&&<p className="text-sm text-slate-400">No captured markets for this filter.</p>}</div>
 <aside className="rounded-xl border border-violet-400/40 bg-gradient-to-b from-violet-950/40 to-[#171c29] p-4 space-y-4 lg:sticky lg:top-4"><div className="flex items-center justify-between gap-2"><h3 className="font-bold text-lg">My shortlist</h3><span className="rounded-full bg-violet-500/20 px-2 py-1 text-xs text-violet-200">{saved.length}</span></div><p className="text-xs text-slate-400">Your selected markets. No automatic parlay or combined odds.</p>{saved.length?saved.map(x=><div key={x.id} className="border-b border-slate-700 pb-2 flex items-center justify-between gap-2"><div><p className="font-semibold text-sm">{x.name}</p><p className="text-xs text-slate-400">{metricLabel(x.metric)} · {x.line} · {x.book}</p></div><button type="button" aria-label={"Remove "+x.name} className="text-slate-300 px-2 py-1" onClick={()=>setSaved(old=>old.filter(y=>y.id!==x.id))}>×</button></div>):<p className="rounded-lg border border-dashed border-slate-700 p-4 text-sm text-slate-400">Add a market to compare it here.</p>}<div className="border-t border-slate-700 pt-3"><p className="text-xs text-slate-400">Market coverage</p><p className="text-sm font-semibold mt-1">{away} @ {home}</p><p className="text-xs text-slate-400 mt-2">{players.size} priced player IDs · {quotes.length} quotes</p>{assigned.map(([team,set])=><p key={team} className="text-xs mt-1">{team}: {set.size} priced players by last observed team</p>)}<p className="text-xs text-amber-300/90 mt-2">Current roster unverified; missing team markets may be unavailable from the feed.</p></div></aside>
 </div>
 </section>
}
