import {readFile,stat} from "node:fs/promises";
import {createHash} from "node:crypto";
import {dirname,join} from "node:path";
import {notFound} from "next/navigation";
import Link from "next/link";
import {metricLabel,objectMap,formatNumber} from "@/lib/researchPresentation";
import {SavePlayer} from "@/components/research/Bookmarks";
import {EventContext,PlayerContext} from "@/components/research/AdvancedContext";
import EvidenceSummary from "@/components/research/EvidenceSummary";
import GameHistory from "@/components/research/GameHistory";
import {windows,trend} from "@/lib/researchTrends";
export const dynamic="force-dynamic";
export const runtime="nodejs";
type Quote={quote_id:string;event_id:string;home_team:string;away_team:string;commence_time:string;player_id:string|null;provider_name:string;bookmaker:string;metric:string;side:string;line:string;american_price:number;source_updated_at:string|null;fetched_at:string;live:boolean|null};
type Feed={sport:string;provider:string;fetched_at:string;rows:Quote[]};
const books:Record<string,string>={draftkings:"DraftKings",fanduel:"FanDuel",betmgm:"BetMGM",betrivers:"BetRivers",bovada:"Bovada"};
export default async function Prices({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 if(process.env.SPORTS_RESEARCH_PRIVATE_PREVIEW!=="1")notFound();
 const q=await searchParams;const sport=q.league==="NFL"?"football_nfl":"basketball_nba",league=sport==="football_nfl"?"NFL":"NBA";
 let feeds:Feed[];
 let oddsHash="";
 try{const root=process.env.SPORTS_RESEARCH_PROJECTION;if(!root)throw Error();const path=join(dirname(root),"odds.json");const info=await stat(path);if(!info.isFile()||info.size>32*1024*1024)throw Error();const raw=await readFile(path,"utf8");if(Buffer.byteLength(raw)>32*1024*1024)throw Error();oddsHash=createHash("sha256").update(raw).digest("hex");const parsed=JSON.parse(raw);if(parsed.version!==1||!Array.isArray(parsed.feeds))throw Error();feeds=parsed.feeds;}catch{return <div className="dashboard-panel p-5">Price snapshot unavailable.</div>;}
 const feed=feeds.find(f=>f.sport===sport);
 const events=[...new Map((feed?.rows??[]).map(r=>[r.event_id,r])).values()];
 const selected=events.find(e=>e.event_id===q.event);
 const filter=typeof q.search==="string"?q.search.slice(0,80).trim():"";
 const rows=(feed?.rows??[]).filter(r=>selected&&r.event_id===selected.event_id&&r.provider_name.toLowerCase().includes(filter.toLowerCase())).sort((a,b)=>a.provider_name.localeCompare(b.provider_name)||a.metric.localeCompare(b.metric)||a.bookmaker.localeCompare(b.bookmaker)||a.side.localeCompare(b.side)||Number(a.line)-Number(b.line));
 let context: Record<string,unknown>={};
 let contextHash="";
 let summary:Record<string,unknown>={};
 try{const path=join(dirname(process.env.SPORTS_RESEARCH_PROJECTION!),"price-context.json");const f=await stat(path);if(f.size>32*1024*1024)throw Error();const raw=await readFile(path,"utf8");const d=JSON.parse(raw);const researchHash=createHash("sha256").update(await readFile(process.env.SPORTS_RESEARCH_PROJECTION!)).digest("hex");if(d.version===1&&d.odds_sha256===oddsHash&&d.research_sha256===researchHash&&Array.isArray(d.events)){contextHash=createHash("sha256").update(raw).digest("hex");context=d.events.find((e:Record<string,unknown>)=>e.league===league&&e.event_id===selected?.event_id)??{};}}catch{}
 try{const path=join(dirname(process.env.SPORTS_RESEARCH_PROJECTION!),"ai-summary.json");if((await stat(path)).size>65536)throw Error();const a=JSON.parse(await readFile(path,"utf8"));if(contextHash&&a.version===1&&a.context_sha256===contextHash&&a.league===league&&a.event_id===selected?.event_id&&a.draft_published===false&&typeof a.analysis==="string")summary=a;}catch{}
 const playerContexts=Array.isArray(context.players)?context.players.map(objectMap):[];
 const listedPlayers=[...new Map(rows.filter(r=>r.player_id).map(r=>[r.player_id!,r])).values()].sort((a,b)=>a.provider_name.localeCompare(b.provider_name));
 const chosen=listedPlayers.find(p=>p.player_id===q.player);
 const playerContext=chosen?playerContexts.find(p=>p.provider_player_id===chosen.player_id):undefined;
 const shownRows=chosen?rows.filter(r=>r.player_id===chosen.player_id):rows;
 const stats=objectMap(playerContext?.performance);
 const age=feed?(Date.now()-Date.parse(feed.fetched_at))/60000:NaN;
 return <div className="max-w-6xl mx-auto space-y-4">
 <Link className="text-sm underline theme-muted" href="/research-preview">Back to research</Link>
 <header><h1 className="text-2xl font-bold">Captured sportsbook prices</h1><p className="theme-muted text-sm mt-2">Private research snapshot from PropLine. Not OLG prices, live offers, rankings or recommendations. Roster availability and settlement remain unverified. Historical context uses exact player IDs.</p></header>
 <div className="dashboard-panel p-4 space-y-3"><div className="flex gap-2">{["NBA","NFL"].map(l=><Link key={l} href={"/research-preview/prices?league="+l} className={"rounded-lg border theme-border px-4 py-2 "+(league===l?"theme-accent-bg":"")}>{l}</Link>)}</div>
 <p className="text-xs theme-muted">{feed?.fetched_at??"No fetch recorded"} · {Number.isFinite(age)&&age>=0&&age<=60?"Recent fetch; market freshness unconfirmed":"Stale or unknown snapshot"}</p>
 <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2">{events.map(e=><Link key={e.event_id} href={"/research-preview/prices?"+new URLSearchParams({league,event:e.event_id})} className="rounded border theme-border p-3 text-sm"><strong>{e.away_team} @ {e.home_team}</strong><p className="text-xs theme-muted mt-1">{e.commence_time} · UTC</p></Link>)}</div></div>
 {selected&&<section className="dashboard-panel p-4"><h2 className="dashboard-heading">{selected.away_team} @ {selected.home_team}</h2>
 <form className="flex gap-2 my-3" action="/research-preview/prices"><input type="hidden" name="league" value={league}/><input type="hidden" name="event" value={selected.event_id}/><input aria-label="Filter player" name="search" defaultValue={filter} className="min-w-0 flex-1 rounded border theme-border theme-surface-raised px-3 py-2" placeholder="Filter player"/><button className="rounded theme-accent-bg px-3">Filter</button></form>
 <p className="text-xs theme-muted mb-2">{context.roster_state==="matching_saved_roster"?"Matching saved lineup (not verified complete).":"No matching confirmed roster; historical team may differ."}</p><p className="text-xs theme-muted mb-2">{rows.length} saved quotes. American prices as reported. Individual market timestamps may be older than the fetch.</p>
 {typeof summary.analysis==="string"&&(!chosen||summary.player_id===chosen.player_id)&&<EvidenceSummary summary={summary} player={playerContexts.find(p=>p.provider_player_id===summary.player_id)} name={(feed?.rows??[]).find(r=>r.event_id===selected.event_id&&r.player_id===summary.player_id)?.provider_name??"Saved player"}/>}
 <EventContext data={context.advanced}/><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 my-4">{listedPlayers.map(p=><Link key={p.player_id} href={"/research-preview/prices?"+new URLSearchParams({league,event:selected.event_id,search:filter,player:p.player_id!})+"#player-context"} className={"rounded-lg border theme-border p-3 text-sm "+(chosen?.player_id===p.player_id?"theme-accent-soft-bg":"theme-hover-surface")}><strong>{p.provider_name}</strong><p className="text-xs theme-muted mt-1">{rows.filter(r=>r.player_id===p.player_id).length} captured quotes · {playerContexts.some(c=>c.provider_player_id===p.player_id)?"Historical context":"History unavailable"}</p></Link>)}</div>
 {chosen&&<section id="player-context" className="rounded-xl border theme-border p-4 my-4 scroll-mt-24"><div className="flex flex-wrap justify-between gap-2"><div><h3 className="text-lg font-semibold">{chosen.provider_name}</h3><p className="text-xs theme-muted">All-team historical season observations before {String(context.game_date??"unknown")}. Current roster status unverified.</p></div><div className="flex flex-wrap gap-2 items-center"><SavePlayer league={league} event={selected.event_id} player={chosen.player_id!} name={chosen.provider_name}/><Link href={"/research-preview/prices?"+new URLSearchParams({league,event:selected.event_id,search:filter})} className="underline text-sm">All players</Link></div></div>
 <div className="grid sm:grid-cols-2 gap-3 mt-4">{Object.entries(stats).map(([metric,value])=>{const w=windows(value),valid=w.filter(v=>v.mean!==null),min=Math.min(0,...valid.map(v=>v.mean!)),max=Math.max(0,...valid.map(v=>v.mean!)),range=max-min||1;return <article key={metric} className="rounded-lg theme-surface-raised p-3"><h4 className="font-semibold">{metricLabel(metric)}</h4><dl className="mt-3 space-y-3">{w.map(v=><div key={v.label}><div className="flex justify-between text-xs"><dt>{v.label} · n={formatNumber(v.n)}</dt><dd className="font-semibold">{formatNumber(v.mean)}</dd></div><div className="relative h-2 rounded theme-bg mt-1" aria-hidden="true">{v.mean!==null&&<div className="absolute h-2 rounded bg-slate-400" style={{left:Math.min((0-min)/range,(v.mean-min)/range)*100+"%",width:Math.abs(v.mean)/range*100+"%"}}/>}</div></div>)}</dl><p className="mt-3 text-xs theme-muted">{trend(value)}</p><GameHistory metric={metric} history={playerContext?.recent_observations}/></article>})}</div>{!Object.keys(stats).length&&<p className="text-sm theme-muted mt-3">Historical context unavailable.</p>}<PlayerContext data={playerContext?.advanced} teams={objectMap(context.advanced).teams}/></section>}
 <h3 className="dashboard-heading my-3">{chosen?"Captured prices for "+chosen.provider_name:"All captured prices"}</h3>
 <div className="sm:hidden space-y-2">{shownRows.map(r=><article key={r.quote_id} className="rounded-lg border theme-border p-3 text-sm"><div className="flex justify-between gap-2"><strong>{r.provider_name}</strong><span>{books[r.bookmaker]??r.bookmaker}</span></div><p className="mt-1">{metricLabel(r.metric)} · {r.side} {r.line} · {r.american_price>0?"+":""}{r.american_price}</p><p className="text-xs theme-muted mt-1">Market timestamp: {r.source_updated_at??"Unknown"}</p></article>)}</div>
 <div className="hidden sm:block overflow-x-auto"><table className="w-full text-sm text-left"><thead className="theme-muted"><tr>{["Player","Statistic","Side / line","Bookmaker","American price","Historical mean / n","Market timestamp"].map(t=><th key={t} className="p-2">{t}</th>)}</tr></thead><tbody>{shownRows.map(r=>{const c=playerContexts.find(p=>p.provider_player_id===r.player_id);const m=objectMap(objectMap(objectMap(c?.performance)[r.metric]).season);return <tr key={r.quote_id} className="border-t theme-border"><td className="p-2">{r.provider_name}</td><td className="p-2">{metricLabel(r.metric)}</td><td className="p-2 capitalize">{r.side} {r.line}</td><td className="p-2">{books[r.bookmaker]??r.bookmaker}</td><td className="p-2">{r.american_price>0?"+":""}{r.american_price}</td><td className="p-2">{formatNumber(m.mean)} / {formatNumber(m.n)}</td><td className="p-2 text-xs theme-muted">{r.source_updated_at??"Unknown"}</td></tr>})}</tbody></table></div></section>}
 </div>
}
