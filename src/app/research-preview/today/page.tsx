import {readFile,stat} from "node:fs/promises";
import {createHash} from "node:crypto";
import {dirname,join} from "node:path";
import {notFound} from "next/navigation";
import {loadProjection} from "@/lib/researchPreview";
import {groupMarkets,automaticComparisons,type MarketQuote} from "@/lib/researchMarketCards";
import {historyRows,summarizeHistory} from "@/lib/researchGameHistory";
import {objectMap,finite} from "@/lib/researchPresentation";
import DailyResearch,{type DailyRow,type DailyGame} from "@/components/research/DailyResearch";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const dayOf=(date:string)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Toronto",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(date));
const hash=(x:Buffer)=>createHash("sha256").update(x).digest("hex");
const age=(x:unknown,now:number)=>typeof x==="string"&&Number.isFinite(Date.parse(x))?Math.floor((now-Date.parse(x))/60000):null;
async function bounded(path:string){const s=await stat(path);if(!s.isFile()||s.size>32*1024*1024)throw Error("invalid snapshot");return readFile(path)}
export default async function Today(){
 if(process.env.SPORTS_RESEARCH_PRIVATE_PREVIEW!=="1")notFound();
 const now=Date.now(),today=dayOf(new Date(now).toISOString());
 let data:Awaited<ReturnType<typeof loadProjection>>;
 try{data=await loadProjection()}catch{return <section><h1 className="text-2xl font-bold">Today's Picks</h1><p>Research snapshot unavailable.</p></section>}
 const games=new Map<string,DailyGame>(),contexts=new Map<string,Record<string,unknown>>(),quotes=new Map<string,MarketQuote[]>();
 for(const e of data.events.filter(e=>e.game_date===today)){
  const key=e.league+":"+e.event_id;
  games.set(key,{key,league:e.league,event:e.event_id,matchup:e.teams.join(" vs "),start:null,quoteCount:0,rosterCount:e.players.length});
  for(const p of e.players)contexts.set(key+":"+p.provider_player_id,{...p});
 }
 let synced=false;
 try{
  const root=dirname(process.env.SPORTS_RESEARCH_PROJECTION!),raw=await bounded(join(root,"odds.json")),d=JSON.parse(raw.toString());
  if(d.version!==1||!Array.isArray(d.feeds))throw Error("invalid odds");
  for(const f of d.feeds){
   const league=f.sport==="basketball_nba"?"NBA":f.sport==="football_nfl"?"NFL":null;
   if(!league||!Array.isArray(f.rows))continue;
   for(const q of f.rows){
    if(!/^\d{1,24}$/.test(q.event_id)||!Number.isFinite(Date.parse(q.commence_time))||dayOf(q.commence_time)!==today)continue;
    const key=league+":"+q.event_id,old=games.get(key);
    const game:DailyGame={key,league,event:q.event_id,matchup:String(q.away_team)+" @ "+String(q.home_team),start:q.commence_time,quoteCount:(old?.quoteCount??0)+1,rosterCount:old?.rosterCount??0};
    games.set(key,game);const a=quotes.get(key)??[];a.push(q);quotes.set(key,a);
   }
  }
  const c=JSON.parse((await bounded(join(root,"price-context.json"))).toString());
  if(c.version!==1||c.odds_sha256!==hash(raw)||c.research_sha256!==hash(await bounded(process.env.SPORTS_RESEARCH_PROJECTION!))||!Array.isArray(c.events))throw Error("context mismatch");
  for(const e of c.events){const key=e.league+":"+e.event_id;if(e.game_date!==today||!games.has(key)||!Array.isArray(e.players))continue;for(const p of e.players){const k=key+":"+p.provider_player_id;contexts.set(k,{...contexts.get(k),...p})}}
  synced=true;
 }catch{}
 const rows:DailyRow[]=[];
 for(const [key,market] of quotes){
  const game=games.get(key)!;
  for(const g of groupMarkets(market)){
   const context=contexts.get(key+":"+g.player),history=historyRows(context?.recent_observations,g.metric,15);
   const season=objectMap(objectMap(objectMap(context?.performance)[g.metric]).season);
   const books=[...new Set(g.quotes.map(q=>q.bookmaker))];
   for(const book of books){
    const eligible=g.quotes.filter(q=>q.bookmaker===book&&q.live===false);
    const newest=Math.max(...eligible.map(q=>Date.parse(q.fetched_at)).filter(Number.isFinite));
    if(!Number.isFinite(newest))continue;
    const recent=eligible.filter(q=>Date.parse(q.fetched_at)===newest);
    const comparison=automaticComparisons(recent,"over").find(x=>x.over.length===1&&x.under.length===1)??automaticComparisons(recent,"over").find(x=>x.over.length===1||x.under.length===1);
    if(!comparison)continue;
    const ten=history.slice(-10),stats=summarizeHistory(ten,comparison.line);
    const injuries=Array.isArray(context?.injury_reports)?context.injury_reports.length:null;
    const minutes=historyRows(context?.recent_observations,"min",10);
    rows.push({id:JSON.stringify([key,g.player,g.metric,book]),game:key,league:game.league,event:game.event,matchup:game.matchup,player:g.player,name:g.name,metric:g.metric,book,line:comparison.line,over:comparison.over.length===1?comparison.over[0].american_price:null,under:comparison.under.length===1?comparison.under[0].american_price:null,age:age(comparison.fetchedAt,now),capturedAt:comparison.fetchedAt,started:game.start===null?null:Date.parse(game.start)<=now,history:ten,mean:stats.mean,season:finite(season.mean)?season.mean:null,role:typeof context?.source_role==="string"?context.source_role:null,injuries,injuryNote:typeof context?.injury_interpretation==="string"?context.injury_interpretation:null,minutes:summarizeHistory(minutes,null).mean,contextVerified:synced&&!!context});
   }
  }
 }
 return <DailyResearch date={today} games={[...games.values()]} rows={rows} generatedAt={data.generated_at} synced={synced} leagues={["NBA","NFL","NHL","MLB"].map(league=>({league,state:data.leagues[league]?.state??"unavailable"}))}/>;
}
