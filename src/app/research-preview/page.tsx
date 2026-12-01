import Link from "next/link";
import {readFile,stat} from "node:fs/promises";
import {dirname,join} from "node:path";
import {notFound} from "next/navigation";
import {loadProjection} from "@/lib/researchPreview";
import {description,formatNumber,metricLabel,objectMap,researchState} from "@/lib/researchPresentation";

export const dynamic="force-dynamic";
export const runtime="nodejs";
type Search=Record<string,string|string[]|undefined>;
const string=(x:unknown)=>typeof x==="string"?x:"";
const queryLink=(values:Record<string,string>)=>"/research-preview?"+new URLSearchParams(values).toString();
const panel="dashboard-panel p-4 sm:p-5";
const control="w-full rounded-lg border theme-border theme-surface-raised px-3 py-2 text-sm";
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
  type Upcoming={event_id:string;home_team:string;away_team:string;commence_time:string;league:string;count:number};
  let upcoming:Upcoming[]=[];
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
        if(!/^\d{1,24}$/.test(r.event_id)||!Number.isFinite(Date.parse(r.commence_time))||Date.parse(r.commence_time)<=Date.now())continue;
        const id=league+":"+r.event_id;const existing=byEvent.get(id);
        if(existing)existing.count++;else byEvent.set(id,{event_id:r.event_id,home_team:r.home_team,away_team:r.away_team,commence_time:r.commence_time,league,count:1});
      }
    }
    upcoming=[...byEvent.values()].sort((a,b)=>Date.parse(a.commence_time)-Date.parse(b.commence_time));
  }catch{}
  const dates=[...new Set(data.events.map(e=>e.game_date))].sort().reverse();
  const requestedLeague=string(q.league);
  const league=["NBA","NFL","NHL","MLB"].includes(requestedLeague)?requestedLeague:"NBA";
  const day=dates.includes(string(q.date))?string(q.date):dates[0]??"";
  const games=data.events.filter(e=>e.league===league&&e.game_date===day);
  const event=games.find(e=>e.event_id===string(q.event));
  const nameFilter=string(q.search).slice(0,80).trim().toLowerCase();
  const player=event?.players.find(p=>p.provider_player_id===string(q.player));
  const base={league,date:day};
  const state=data.leagues[league]?.state;
  const projectionMinutes=Math.floor((Date.now()-Date.parse(data.generated_at))/60000);
  return <div className="mx-auto max-w-7xl space-y-5">
    <header className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-widest theme-highlight">Private staging · descriptive research</p>
      <h1 className="text-2xl sm:text-3xl font-bold">Matchup research</h1>
      <p className="theme-muted text-sm">Saved provider evidence, not a live schedule. Predictions and market rankings are disabled. Browse captured upcoming events and saved lineup snapshots from this dashboard.</p>
      <Link href="/research-preview/prices" className="inline-block text-sm underline">View captured sportsbook prices</Link>
      <p className="text-xs theme-muted">Exported {data.generated_at} · {projectionMinutes<0?"Future timestamp":projectionMinutes>60?"Stale export":"Recent export"}</p>
    </header>
    <section className={panel}>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {["NBA","NFL","NHL","MLB"].map(l=><Link key={l} href={queryLink({league:l,date:day})} className={"rounded-lg border p-3 text-center text-sm "+(league===l?"theme-accent-bg theme-border-accent":"theme-border theme-hover-surface")}>
          <span className="font-semibold block">{l}</span><span className="text-xs">{data.leagues[l]?.state==="descriptive_only"?"Research":"Data incomplete"}</span>
        </Link>)}
      </div>
      <form className="mt-4 flex flex-wrap gap-2 items-end" action="/research-preview">
        <input type="hidden" name="league" value={league}/>
        <label className="flex-1 min-w-40 text-xs theme-muted">Saved matchup date<select name="date" defaultValue={day} className={control}>{dates.map(d=><option key={d}>{d}</option>)}</select></label>
        <button type="submit" className="rounded-lg theme-accent-bg px-4 py-2 text-sm">View date</button>
      </form>
    </section>
    {state==="descriptive_only"&&<section className={panel}><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="dashboard-heading">Upcoming priced matchups</h2><Link className="text-sm underline theme-muted" href={"/research-preview/prices?league="+league}>Browse prices</Link></div><p className="text-xs theme-muted mt-2">From saved odds snapshots, not a complete schedule. Current availability unverified.</p><div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-3">{upcoming.filter(e=>e.league===league).map(e=><Link key={e.event_id} href={"/research-preview/prices?"+new URLSearchParams({league,event:e.event_id})} className="rounded-lg border theme-border p-3 theme-hover-surface"><strong className="text-sm">{e.away_team} @ {e.home_team}</strong><p className="text-xs theme-muted mt-1">{new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(e.commence_time))} ET</p><p className="text-xs theme-muted">{e.count} captured prices · roster unverified</p></Link>)}</div>{!upcoming.some(e=>e.league===league)&&<p className="text-sm theme-muted mt-3">No upcoming priced matchups in the saved feed.</p>}</section>}
    {state!=="descriptive_only"?<section className={panel}><h2 className="dashboard-heading">Research unavailable</h2><p className="theme-muted text-sm mt-2">Individual game-log coverage is incomplete for this league.</p></section>:
    <section className={panel}>
      <h2 className="dashboard-heading mb-3">Saved matchups <span className="theme-muted font-normal text-sm">({games.length})</span></h2>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {games.map(e=><Link key={e.event_id} href={queryLink({...base,event:e.event_id})} className={"rounded-lg border p-3 space-y-1 "+(event?.event_id===e.event_id?"theme-border-accent theme-accent-soft-bg":"theme-border theme-hover-surface")}>
          <p className="font-semibold text-base">{e.teams.join(" vs ")}</p>
          <p className="text-xs theme-muted">{e.players.length} listed entries · {age(e.lineup_freshness)}</p>
          <p className="text-xs theme-muted">{Object.values(e.coverage).some(v=>objectMap(v).starter_only)?"Partial starters-only coverage":"Provider list not verified complete"}</p>
        </Link>)}
      </div>
      {!games.length&&<p className="theme-muted text-sm">No saved matchup records for this date.</p>}
    </section>}
    {event&&<section className={panel}>
      <h2 className="dashboard-heading">{event.teams.join(" vs ")} · roster</h2>
      <p className="text-xs theme-muted mt-1">Lineups: {age(event.lineup_freshness)} · Injuries: {age(event.injury_freshness)}. No report does not mean healthy.</p>
      <form action="/research-preview" className="flex gap-2 mt-4">
        {Object.entries({...base,event:event.event_id}).map(([k,v])=><input key={k} type="hidden" name={k} value={v}/>)}
        <input aria-label="Filter players" name="search" defaultValue={nameFilter} placeholder="Filter player name or position" className={control}/>
        <button className="theme-accent-bg rounded-lg px-3 text-sm">Filter</button>
      </form>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-4">
        {event.teams.map(team=><div key={team}><h3 className="font-semibold mb-2">{team} <span className="text-xs theme-muted">· {event.players.filter(p=>p.team===team).length} listed</span></h3>
          <div className="divide-y theme-border rounded-lg border overflow-hidden">{event.players.filter(p=>p.team===team&&(!nameFilter||[p.provider_name,p.position,p.source_role].some(v=>v?.toLowerCase().includes(nameFilter)))).map(p=>
            <Link key={p.provider_player_id} href={queryLink({...base,event:event.event_id,search:nameFilter,player:p.provider_player_id})+"#player-evidence"} className={"block p-3 "+(player?.provider_player_id===p.provider_player_id?"theme-accent-soft-bg":"theme-hover-surface")}>
              <div className="flex justify-between gap-2 flex-wrap"><span className="font-medium">{p.provider_name??p.provider_player_id}</span><span className="text-xs theme-muted">{p.position??"?"} · {p.source_role??"unknown"}</span></div>
              <p className="text-xs theme-muted mt-1">{researchState(p.research_state)} · {p.max_metric_observations} max metric observations · {p.source_lineup_status??"unknown"}</p>
            </Link>)}</div>
        </div>)}
      </div>
    </section>}
    {event&&player&&<section id="player-evidence" className={panel+" scroll-mt-24"}>
      <h2 className="text-xl font-semibold">{player.provider_name??player.provider_player_id} · historical evidence</h2>
      <p className="text-sm theme-muted mt-1">{player.team} · {researchState(player.research_state)} · strictly before {event.history_as_of_exclusive}</p>
      <p className="text-sm mt-3">Injury information: {player.injury_reports.length?player.injury_reports.map(r=>{const o=objectMap(r);return "Source "+string(o.normalized_status)+", official field "+string(o.official_status)}).join("; "):"No matching source report; status unknown."}</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-4">
        {Object.entries(player.performance).map(([key,value])=>{const m=objectMap(value),s=objectMap(m.season),r=objectMap(m.last_five_appearances),prior=objectMap(m.preceding_ten_appearances);return <article key={key} className="rounded-lg border theme-border p-3">
          <h3 className="font-semibold">{metricLabel(key)}</h3>
          <dl className="grid grid-cols-3 gap-2 mt-3 text-sm">
            {([["Season",s],["Recent 5",r],["Prior 10",prior]] as const).map(([title,v])=><div key={title}><dt className="theme-muted text-xs">{title}</dt><dd className="text-lg font-semibold">{formatNumber(v.mean)}</dd><dd className="theme-muted text-xs">n={formatNumber(v.n)}</dd></div>)}
          </dl><p className="text-xs theme-muted mt-2">Median {formatNumber(s.median)} · range {formatNumber(s.min)}–{formatNumber(s.max)}</p>
          <p className="text-xs theme-muted mt-2">{description(value)}</p>
        </article>})}
      </div>
      {!Object.keys(player.performance).length&&<p className="theme-muted mt-3 text-sm">No supported historical statistics available.</p>}
      {player.workload&&<><h3 className="dashboard-heading mt-5 mb-3">Observed workload</h3><div className="grid grid-cols-2 sm:grid-cols-4 gap-3">{Object.entries(player.workload).map(([key,val])=>{const w=objectMap(val),r=objectMap(w.recent),p=objectMap(w.prior);return <div key={key} className="rounded-lg border theme-border p-3"><p className="text-sm">{metricLabel(key)}</p><p className="text-lg font-semibold">{formatNumber(r.mean)}</p><p className="text-xs theme-muted">Prior {formatNumber(p.mean)} · Δ {formatNumber(w.mean_delta)}</p></div>})}</div></>}
      <p className="mt-5 text-xs theme-muted">These are deterministic historical summaries, not generated predictions or advice. Missing statistics are shown as unavailable, not zero.</p>
    </section>}
  </div>;
}
