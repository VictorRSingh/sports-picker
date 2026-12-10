import {RecordSelection} from "@/components/research/SelectionTracker";
import FeaturedMarkets from "@/components/research/FeaturedMarkets";
import MatchupBanner from "@/components/research/MatchupBanner";
import type {MarketQuote} from "@/lib/researchMarketCards";
import GameHistory from "@/components/research/GameHistory";
import StatDistribution from "@/components/research/StatDistribution";
import Link from "next/link";
import {readFile,stat} from "node:fs/promises";
import {createHash} from "node:crypto";
import {dirname,join} from "node:path";
import {notFound} from "next/navigation";
import {loadProjection} from "@/lib/researchPreview";
import {description,finite,formatNumber,metricLabel,objectMap,researchState} from "@/lib/researchPresentation";

export const dynamic="force-dynamic";
export const runtime="nodejs";
type Search=Record<string,string|string[]|undefined>;
const string=(x:unknown)=>typeof x==="string"?x:"";
const queryLink=(values:Record<string,string>)=>"/research-preview?"+new URLSearchParams(values).toString();
const panel="rounded-2xl border border-slate-700/70 bg-[#121d2e] p-4 sm:p-5";
const control="mt-1 w-full min-w-0 rounded-lg border border-slate-600 bg-slate-950/40 px-3 py-2.5 text-sm";
const formatDate=(date:string)=>new Intl.DateTimeFormat("en-CA",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Toronto"}).format(new Date(date));
function EvidenceWindows({value}:{value:unknown}){
 const m=objectMap(value);
 const windows=[{label:"Season",data:objectMap(m.season)},{label:"Prior 10",data:objectMap(m.preceding_ten_appearances)},{label:"Last 5",data:objectMap(m.last_five_appearances)}];
 const values=windows.map(w=>w.data.mean).filter(finite);
 const low=Math.min(0,...values),high=Math.max(0,...values),span=high-low||1;
 return <div className="mt-4 space-y-3">{windows.map(w=><div key={w.label}>
 <div className="mb-1 flex flex-wrap items-baseline justify-between gap-2 text-xs text-slate-400"><span>{w.label} · n={formatNumber(w.data.n)}</span><strong className="text-sm tabular-nums text-slate-100">{formatNumber(w.data.mean)}</strong></div>
 <div aria-hidden="true" className="relative h-2 rounded-full bg-slate-950/60">{finite(w.data.mean)&&<div className={"absolute h-2 rounded-full "+(w.label==="Last 5"?"bg-blue-400":"bg-slate-500")} style={{left:Math.min(-low/span,(w.data.mean-low)/span)*100+"%",width:Math.abs(w.data.mean)/span*100+"%"}}/>}</div>
 </div>)}</div>
}

function age(value:unknown) {
  const time=Date.parse(string(objectMap(value).fetched_at));
  if(!Number.isFinite(time))return "Unknown";
  const minutes=Math.floor((Date.now()-time)/60000);
  return minutes<0?"Future timestamp":minutes>60?"Stale · "+minutes+" min old":"Fetched "+minutes+" min ago · unconfirmed";
}
export default async function ResearchPreview({searchParams}:{searchParams:Promise<Search>}) {
  if(process.env.SPORTS_RESEARCH_PRIVATE_PREVIEW!=="1")notFound();
  const q=await searchParams;
  let data:Awaited<ReturnType<typeof loadProjection>>;
  try{data=await loadProjection();}catch{return <section className={panel}><h1 className="text-xl font-semibold">Research preview unavailable</h1><p className="theme-muted mt-2">The private evidence export is missing or invalid.</p></section>;}
  type Upcoming={event_id:string;home_team:string;away_team:string;commence_time:string;league:string;count:number;fetched_at:string};
  let upcoming:Upcoming[]=[];
  const pricedContexts=new Map<string,Record<string,unknown>[]>();
  let contextVerified=false;
  const gameDay=(t:string)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(t));
  const marketRows=new Map<string,MarketQuote[]>();
  try{
    const path=join(dirname(process.env.SPORTS_RESEARCH_PROJECTION!),"odds.json");
    if((await stat(path)).size>32*1024*1024)throw Error();
    const raw=await readFile(path,"utf8");const d=JSON.parse(raw);
    if(d.version!==1||!Array.isArray(d.feeds))throw Error();
    const byEvent=new Map<string,Upcoming>();
    for(const f of d.feeds){
      const league=f.sport==="basketball_nba"?"NBA":f.sport==="football_nfl"?"NFL":null;
      if(!league||!Array.isArray(f.rows))continue;
      for(const r of f.rows){
        if(!/^\d{1,24}$/.test(r.event_id)||!Number.isFinite(Date.parse(r.commence_time)))continue;
        const id=league+":"+r.event_id;const existing=byEvent.get(id);
        const rows=marketRows.get(id)??[];rows.push(r);marketRows.set(id,rows);
        if(existing)existing.count++;else byEvent.set(id,{event_id:r.event_id,home_team:r.home_team,away_team:r.away_team,commence_time:r.commence_time,league,count:1,fetched_at:f.fetched_at});
      }
    }
    upcoming=[...byEvent.values()].sort((a,b)=>Date.parse(a.commence_time)-Date.parse(b.commence_time));
    try{
      const contextPath=join(dirname(path),"price-context.json");
      if((await stat(contextPath)).size>32*1024*1024)throw Error();
      const ctx=JSON.parse(await readFile(contextPath,"utf8"));
      const hash=(v:string|Buffer)=>createHash("sha256").update(v).digest("hex");
      if(ctx.version!==1||ctx.odds_sha256!==hash(raw)||ctx.research_sha256!==hash(await readFile(process.env.SPORTS_RESEARCH_PROJECTION!))||!Array.isArray(ctx.events))throw Error();
      for(const e of ctx.events){const k=e.league+":"+e.event_id;const m=byEvent.get(k);if(m&&e.game_date===gameDay(m.commence_time)&&Array.isArray(e.players))pricedContexts.set(k,e.players.map(objectMap));}
      contextVerified=true;
    }catch{}
  }catch{}
  const allDates=[...new Set(data.events.map(e=>e.game_date))].sort().reverse();
  const requestedLeague=string(q.league);
  const league=["NBA","NFL","NHL","MLB"].includes(requestedLeague)?requestedLeague:"NBA";
  const priced=upcoming.filter(e=>e.league===league);
  const current=priced.filter(e=>Date.parse(e.commence_time)>Date.now());
  const priceById=new Map(priced.map(e=>[e.event_id,e]));
  const saved=data.events.filter(e=>e.league===league);
  const dates=[...new Set([...saved.map(e=>e.game_date),...priced.map(e=>gameDay(e.commence_time))])].sort();
  const requestedEvent=string(q.event),requestedDate=string(q.date);
  const rosterRequested=q.view==="roster"||!!q.player||!!q.search||!!q.role||!!q.team||!!q.coverage;
  const linkedSaved=saved.find(e=>e.event_id===requestedEvent);
  const linkedPrice=priceById.get(requestedEvent);
  const linkedDate=rosterRequested?linkedSaved?.game_date:linkedPrice?gameDay(linkedPrice.commence_time):linkedSaved?.game_date;
  const day=dates.includes(requestedDate)?requestedDate:linkedDate??(current[0]?gameDay(current[0].commence_time):saved.map(e=>e.game_date).sort().at(-1)??dates.at(-1)??allDates[0]??"");
  const games=saved.filter(e=>e.game_date===day);
  const pricedGames=priced.filter(e=>gameDay(e.commence_time)===day);
  const event=games.find(e=>e.event_id===requestedEvent);
  const showRoster=!!event&&rosterRequested;
  const selectedPrice=!rosterRequested?(requestedEvent?pricedGames.find(e=>e.event_id===requestedEvent):pricedGames[0]):undefined;
  const selected=event??games[0];
  const selectedIndex=games.findIndex(e=>e.event_id===selected?.event_id);
  const previousGame=games.length>1?games[(selectedIndex+games.length-1)%games.length]:null;
  const nextGame=games.length>1?games[(selectedIndex+1)%games.length]:null;
  const today=gameDay(new Date().toISOString());
  const activeQuotes=selected&&priceById.has(selected.event_id)&&gameDay(priceById.get(selected.event_id)!.commence_time)===day?marketRows.get(league+":"+selected.event_id)??[]:[];
  const rosterContexts=selected?.players.map(p=>({...p,last_observed_team:p.team}))??[];
  const pricedIndex=pricedGames.findIndex(e=>e.event_id===selectedPrice?.event_id);
  const pricedPrev=pricedGames.length>1?pricedGames[(pricedIndex+pricedGames.length-1)%pricedGames.length]:null;
  const pricedNext=pricedGames.length>1?pricedGames[(pricedIndex+1)%pricedGames.length]:null;
  const matchingRoster=selectedPrice?games.find(e=>e.event_id===selectedPrice.event_id):undefined;
  const nameFilter=string(q.search).slice(0,80).trim().toLowerCase();
  const player=event?.players.find(p=>p.provider_player_id===string(q.player));
  const base={league,date:day,view:"roster"};
  const roles=["all","starter","bench","inactive","unknown"];
  const role=roles.includes(string(q.role))?string(q.role):"all";
  const coverage=string(q.coverage)==="history"?"history":"all";
  const playerTeam=event?.teams.includes(string(q.team))?string(q.team):"all";
  const filters={search:nameFilter,role,coverage,team:playerTeam};
  const visiblePlayers=(event?.players??[]).filter(p=>
    (!nameFilter||[p.provider_name,p.position,p.source_role].some(v=>v?.toLowerCase().includes(nameFilter)))&&
    (role==="all"||(p.source_role??"unknown")===role)&&
    (coverage==="all"||p.research_state==="descriptive_only")&&
    (playerTeam==="all"||p.team===playerTeam));
  const rosterHistory=event?.players.filter(p=>p.research_state==="descriptive_only").length??0;
  const rosterBench=event?.players.filter(p=>p.source_role==="bench").length??0;
  const reported=event?.players.filter(p=>p.injury_reports.length>0).length??0;
  const state=data.leagues[league]?.state;
  const projectionMinutes=Math.floor((Date.now()-Date.parse(data.generated_at))/60000);
  return <div className="mx-auto max-w-7xl space-y-5">
    <header className="space-y-2">
      <p className="text-[10px] font-bold uppercase tracking-widest theme-highlight">Private staging · descriptive research</p>
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-lg font-bold">Matchup research</h1><p className="text-xs text-slate-400">Saved export: {formatDate(data.generated_at)} ET · {projectionMinutes<0?"Future timestamp":projectionMinutes>60?"Stale":"Recent"}</p></div>
      <div className="sp-leagues">{["NBA","NFL","NHL","MLB"].map(l=><Link key={l} href={queryLink({league:l})} aria-current={league===l?"page":undefined} className="sp-league"><span aria-hidden="true">{l==="NBA"?"◉":l==="NFL"?"◈":l==="NHL"?"✦":"◆"}</span>{l}</Link>)}</div>
      <div className="sp-date-strip" aria-label="Matchup dates">{dates.length?dates.map(d=><Link key={d} href={queryLink({league,date:d})} aria-current={day===d?"date":undefined} className="sp-date">{d===today?"Today":new Intl.DateTimeFormat("en-CA",{weekday:"short",timeZone:"UTC"}).format(new Date(d+"T12:00:00Z"))}<span className="block mt-0.5">{new Intl.DateTimeFormat("en-CA",{month:"short",day:"numeric",timeZone:"UTC"}).format(new Date(d+"T12:00:00Z"))}</span></Link>):<p className="text-xs text-slate-400">No captured or saved dates for this league</p>}</div>
      <div className="flex flex-wrap gap-2 items-center"><Link href="/research-preview/prices" className="sp-chip">Browse captured prices</Link><Link href="/research-preview/models" className="rounded-lg border border-slate-600 px-4 py-2.5 text-sm font-semibold hover:bg-slate-800">Model performance</Link><span className="text-xs text-slate-400">Saved data only · no live schedule</span></div>
    </header>
    {state!=="descriptive_only"?<section className={panel}><h2 className="dashboard-heading">Research unavailable</h2><p className="theme-muted text-sm mt-2">Individual game-log coverage is incomplete for this league.</p></section>:<>
    {selectedPrice?<section className="space-y-3">
      <div className="sp-banner-carousel">{pricedPrev&&<Link aria-label="Previous matchup" href={queryLink({league,date:day,event:pricedPrev.event_id})} className="sp-carousel-arrow">‹</Link>}<MatchupBanner league={league} away={selectedPrice.away_team} home={selectedPrice.home_team} center={formatDate(selectedPrice.commence_time)+" ET"} sub={selectedPrice.count+" captured quotes · "+age({fetched_at:selectedPrice.fetched_at})} tag={Date.parse(selectedPrice.commence_time)>Date.now()?"Upcoming at capture":"Saved market"}/>{pricedNext&&<Link aria-label="Next matchup" href={queryLink({league,date:day,event:pricedNext.event_id})} className="sp-carousel-arrow">›</Link>}</div>
      <div className="sp-matchup-list" aria-label="Choose priced matchup">{[...pricedGames.map(e=>({id:e.event_id,label:e.away_team+" vs "+e.home_team})),...games.filter(e=>!pricedGames.some(p=>p.event_id===e.event_id)).map(e=>({id:e.event_id,label:e.teams.join(" vs ")+" · history only"}))].map(e=><Link key={e.id} href={queryLink({league,date:day,event:e.id})} aria-current={selectedPrice.event_id===e.id?"true":undefined} className="sp-matchup-link">{e.label}</Link>)}</div>
      <div className="flex flex-wrap items-center gap-2"><span className="sp-chip sp-chip-active">◎ Props</span>{matchingRoster?<Link href={queryLink({league,date:day,event:selectedPrice.event_id,view:"roster"})+"#roster"} className="sp-chip">Players &amp; lineups</Link>:<span className="text-xs text-slate-400">No matching saved lineup. Current roster unverified.</span>}<Link href={"/research-preview/prices?"+new URLSearchParams({league,event:selectedPrice.event_id})} className="sp-chip">Full market research</Link></div>
      {(!contextVerified||!pricedContexts.has(league+":"+selectedPrice.event_id))&&<p className="text-xs text-amber-200">Historical context unavailable or out of sync. Captured lines remain visible; no historical ranking without evidence.</p>}
      <div id="prop-feed"><FeaturedMarkets key={league+":"+selectedPrice.event_id+":priced"} quotes={marketRows.get(league+":"+selectedPrice.event_id)??[]} contexts={pricedContexts.get(league+":"+selectedPrice.event_id)??[]} league={league} event={selectedPrice.event_id} away={selectedPrice.away_team} home={selectedPrice.home_team}/></div>
    </section>:selected?<section className="space-y-3"><div className="sp-banner-carousel">{previousGame&&<Link aria-label="Previous matchup" href={queryLink({league,date:day,event:previousGame.event_id})} className="sp-carousel-arrow">‹</Link>}<MatchupBanner league={league} away={selected.teams[0]} home={selected.teams[1]} center={day===today?"Today":day} sub={activeQuotes.length?activeQuotes.length+" saved quotes · "+age({fetched_at:priceById.get(selected.event_id)?.fetched_at}):"Manual line research"} tag="Saved matchup"/>{nextGame&&<Link aria-label="Next matchup" href={queryLink({league,date:day,event:nextGame.event_id})} className="sp-carousel-arrow">›</Link>}</div>
      <div className="sp-matchup-list" aria-label="Choose saved matchup">{games.map(e=><Link key={e.event_id} href={queryLink({league,date:day,event:e.event_id})} aria-current={selected.event_id===e.event_id?"true":undefined} className="sp-matchup-link"><span className="text-violet-300" aria-hidden="true">◇</span>{e.teams.join(" vs ")}</Link>)}</div>
      <div className="flex flex-wrap items-center gap-2"><Link href={queryLink({league,date:day,event:selected.event_id})+"#prop-feed"} className="sp-chip sp-chip-active">◎ Props</Link><Link href={queryLink({league,date:day,event:selected.event_id,view:"roster"})+"#roster"} className="sp-chip">Players &amp; lineups</Link>{activeQuotes.length>0&&<Link href={"/research-preview/prices?"+new URLSearchParams({league,event:selected.event_id})} className="sp-chip">Captured prices</Link>}<span className="text-xs text-slate-400">Lineups: {age(selected.lineup_freshness)}</span></div>
      {!showRoster&&<div id="prop-feed" className="scroll-mt-4"><FeaturedMarkets key={league+":"+selected.event_id} quotes={activeQuotes.filter(q=>rosterContexts.some(p=>p.provider_player_id===q.player_id))} contexts={rosterContexts} league={league} event={selected.event_id} away={selected.teams[0]} home={selected.teams[1]} rosterDate={day}/></div>}
    </section>:<p className="text-sm theme-muted">No captured or saved matchup records for this date.</p>}
    {current.length>0&&<details className={panel}><summary className="cursor-pointer font-semibold">Upcoming games with captured props ({current.length})</summary><div className="grid sm:grid-cols-2 gap-2 mt-3">{current.map(e=><Link key={e.event_id} href={queryLink({league,date:gameDay(e.commence_time),event:e.event_id})} className="sp-matchup-link"><span>{e.away_team} @ {e.home_team}<span className="block text-xs text-slate-400">{formatDate(e.commence_time)} ET · {age({fetched_at:e.fetched_at})}</span></span></Link>)}</div></details>}
    </>}
    {event&&showRoster&&<section id="roster" className={panel+" scroll-mt-24"}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="text-xs uppercase tracking-widest text-blue-300">{league} · Saved roster</p><h2 className="mt-1 text-2xl font-bold">{event.teams.join(" vs ")}</h2><p className="mt-1 text-xs text-slate-400">Lineups: {age(event.lineup_freshness)} · Injuries: {age(event.injury_freshness)}</p></div>
        {priceById.has(event.event_id)?<Link className="rounded-lg border border-slate-600 px-3 py-2 text-sm text-blue-200 hover:bg-slate-800" href={"/research-preview/prices?"+new URLSearchParams({league,event:event.event_id})}>View player props</Link>:<span className="text-xs text-slate-400">No captured lines for this game</span>}
      </div>
      <div className="my-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{[{label:"Listed players",value:event.players.length},{label:"With history",value:rosterHistory},{label:"Listed bench",value:rosterBench},{label:"Injury reports",value:reported}].map(x=><div key={x.label} className="rounded-xl border border-slate-700/60 bg-slate-950/30 p-3"><p className="text-xs text-slate-400">{x.label}</p><p className="mt-1 text-2xl font-bold tabular-nums">{x.value}</p></div>)}</div>
      <p className="text-xs text-slate-400">Roles and injuries reflect the saved provider snapshot. No report does not mean healthy; a listed starter is not confirmed to play.</p>
      <form action="/research-preview#roster" className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-[2fr_1fr_1fr_1fr_auto] lg:items-end">
        {Object.entries({...base,event:event.event_id}).map(([k,v])=><input key={k} type="hidden" name={k} value={v}/>)}
        <label className="col-span-2 text-xs text-slate-300 lg:col-span-1">Find a player<input name="search" defaultValue={nameFilter} placeholder="Name or position" className={control}/></label>
        <label className="text-xs text-slate-300">Team<select name="team" defaultValue={playerTeam} className={control}>{["all",...event.teams].map(t=><option key={t} value={t}>{t==="all"?"Both teams":t}</option>)}</select></label>
        <label className="text-xs text-slate-300">Listed role<select name="role" defaultValue={role} className={control}>{roles.map(r=><option key={r} value={r}>{r==="all"?"All roles":r[0].toUpperCase()+r.slice(1)}</option>)}</select></label>
        <label className="text-xs text-slate-300">Evidence<select name="coverage" defaultValue={coverage} className={control}><option value="all">All players</option><option value="history">With history</option></select></label>
        <button className="min-h-11 rounded-lg bg-blue-500/20 px-4 py-2 text-sm font-semibold text-blue-200 hover:bg-blue-500/30">Apply filters</button>
      </form>
      <div className="mt-4 flex items-center justify-between gap-2 text-xs text-slate-400"><span>{visiblePlayers.length} of {event.players.length} listed players · alphabetical</span><Link href={queryLink({...base,event:event.event_id})+"#roster"} className="text-blue-200 underline">Reset filters</Link></div>
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {event.teams.filter(team=>playerTeam==="all"||team===playerTeam).map(team=>{
          const members=visiblePlayers.filter(p=>p.team===team).sort((a,b)=>(a.provider_name??a.provider_player_id).localeCompare(b.provider_name??b.provider_player_id));
          return <div key={team} className="min-w-0"><h3 className="mb-2 text-sm font-semibold">{team} <span className="text-xs font-normal text-slate-400">· {members.length} shown</span></h3>
          <div className="space-y-2">{members.map(p=><Link key={p.provider_player_id} href={queryLink({...base,event:event.event_id,...filters,player:p.provider_player_id})+"#player-evidence"} aria-current={player?.provider_player_id===p.provider_player_id?"true":undefined} className={"block rounded-xl border p-3 transition-colors "+(player?.provider_player_id===p.provider_player_id?"border-blue-400/70 bg-blue-500/10":"border-slate-700/70 bg-slate-950/25 hover:bg-slate-800")}>
            <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="font-semibold break-words">{p.provider_name??p.provider_player_id}</p><p className="mt-1 text-xs text-slate-400">{p.position??"Position unknown"} · {p.source_role??"Role unknown"}</p></div><span className="shrink-0 text-xs text-blue-200">Player history →</span></div>
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-400"><span>{researchState(p.research_state)}</span><span>{p.max_metric_observations} max stat observations</span>{p.injury_reports.length>0&&<span className="text-amber-200">Source injury report</span>}</div>
            {p.research_state==="descriptive_only"&&<div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">{Object.entries(p.performance).filter(([,v])=>finite(objectMap(objectMap(v).last_five_appearances).mean)).slice(0,3).map(([k,v])=><div key={k} className="min-w-0 rounded-lg bg-slate-900/70 px-2 py-2"><p className="text-[11px] leading-tight text-slate-400">{metricLabel(k)} · L5</p><p className="mt-1 text-sm font-semibold tabular-nums">{formatNumber(objectMap(objectMap(v).last_five_appearances).mean)}</p></div>)}</div>}
          </Link>)}</div>
          {!members.length&&<p className="rounded-lg border border-slate-700/70 p-3 text-sm text-slate-400">No matching players for this team.</p>}</div>
        })}
      </div>
    </section>}
    {event&&player&&<section id="player-evidence" className={panel+" scroll-mt-24"}>
      <div className="flex flex-wrap justify-between items-start gap-3"><div><p className="text-xs uppercase tracking-widest text-blue-300">Player research</p><h2 className="mt-1 text-2xl font-bold">{player.provider_name??player.provider_player_id}</h2></div><Link href={queryLink({...base,event:event.event_id,...filters})+"#roster"} className="text-sm text-blue-200 underline">Back to roster</Link></div>
      <p className="text-sm theme-muted mt-1">{player.team} · {researchState(player.research_state)} · strictly before {event.history_as_of_exclusive}</p>
      <p className="mt-3 text-sm text-slate-300">Compare a line from your sportsbook against past games. These observations cover the listed team only.</p>
      <p className="text-sm mt-3">Injury information: {player.injury_reports.length?player.injury_reports.map(r=>{const o=objectMap(r);return "Source "+string(o.normalized_status)+", official field "+string(o.official_status)}).join("; "):"No matching source report; status unknown."}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-4">
        {Object.entries(player.performance).map(([key,value])=>{return <article key={key} className="rounded-xl border border-slate-700/70 bg-slate-950/25 p-4">
          <h3 className="font-semibold">{metricLabel(key)}</h3>
          <div className="mt-3 grid grid-cols-2 gap-2"><div><p className="text-xs theme-muted">Last 5 average</p><p className="text-xl font-bold">{formatNumber(objectMap(objectMap(value).last_five_appearances).mean)}</p></div><div><p className="text-xs theme-muted">Season average</p><p className="text-xl font-bold">{formatNumber(objectMap(objectMap(value).season).mean)}</p></div></div>{Array.isArray(player.recent_observations)&&player.recent_observations.length>0?<GameHistory key={player.provider_player_id+":"+key} metric={key} history={player.recent_observations}/>:<p className="text-xs theme-muted mt-3">Individual game results unavailable in this saved export.</p>}<details className="mt-3"><summary className="cursor-pointer text-sm text-blue-200">Advanced statistics</summary><EvidenceWindows value={value}/><StatDistribution value={value}/><p className="text-xs theme-muted mt-2">{description(value)}</p></details>
        </article>})}
      </div>
      {!Object.keys(player.performance).length&&<p className="theme-muted mt-3 text-sm">No supported historical statistics available.</p>}
      {player.workload&&<><h3 className="dashboard-heading mt-5 mb-3">Observed workload</h3><div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{Object.entries(player.workload).map(([key,val])=>{const w=objectMap(val),r=objectMap(w.recent),p=objectMap(w.prior);return <div key={key} className="rounded-lg border theme-border p-3"><p className="text-sm">{metricLabel(key)}</p><p className="text-lg font-semibold">{formatNumber(r.mean)}</p><p className="text-xs theme-muted">Prior {formatNumber(p.mean)} · Δ {formatNumber(w.mean_delta)}</p></div>})}</div></>}
      <RecordSelection key={event.event_id+":"+player.provider_player_id} league={event.league} event={event.event_id} player={player.provider_player_id} name={player.provider_name??player.provider_player_id} metrics={Object.keys(player.performance)}/><p className="mt-5 text-xs theme-muted">These are deterministic historical summaries, not generated predictions or advice. Missing statistics are shown as unavailable, not zero.</p>
    </section>}
  </div>;
}
