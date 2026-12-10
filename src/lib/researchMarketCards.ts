export type MarketQuote={quote_id:string;event_id:string;player_id:string|null;provider_name:string;metric:string;side:string;line:string;bookmaker:string;american_price:number;source_updated_at:string|null;fetched_at:string;live?:boolean|null};
export type MarketGroup<T extends MarketQuote>={player:string;name:string;metric:string;quotes:T[]};
export function groupMarkets<T extends MarketQuote>(rows:T[]):MarketGroup<T>[] {
 const groups=new Map<string,MarketGroup<T>>();
 for(const q of rows){
   if(!q.player_id||!(/^(nba|espn):\d{1,24}$/.test(q.player_id)))continue;
   const key=q.player_id+"|"+q.metric;
   const g=groups.get(key)??{player:q.player_id,name:q.provider_name,metric:q.metric,quotes:[]};
   g.quotes.push(q);groups.set(key,g);
 }
 return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name)||a.metric.localeCompare(b.metric)||a.player.localeCompare(b.player));
}
export function recentCounts(values:unknown[],line:number){
 const valid=values.filter((v):v is number=>typeof v==="number"&&Number.isFinite(v));
 return {n:valid.length,above:valid.filter(v=>v>line).length,equal:valid.filter(v=>v===line).length,below:valid.filter(v=>v<line).length};
}

export type ComparisonRow={bookmaker:string;line:number;live:boolean|null;fetchedAt:string;sourceUpdatedAt:string|null;over:MarketQuote[];under:MarketQuote[]};
// Do not combine different snapshots, timestamps, game states, or conflicting prices.
export function compareQuotes(quotes:MarketQuote[]):ComparisonRow[]{
 const rows=new Map<string,ComparisonRow>();
 for(const q of quotes){
  if(!q.line.trim()||!Number.isFinite(Number(q.line))||Math.abs(Number(q.line))>100000||Number(q.line)*2%1!==0||!["over","under"].includes(q.side)||!Number.isInteger(q.american_price)||Math.abs(q.american_price)<100||!Number.isFinite(Date.parse(q.fetched_at)))continue;
  const line=Number(q.line),live=typeof q.live==="boolean"?q.live:null;
  const key=JSON.stringify([q.event_id,q.player_id,q.metric,q.bookmaker,line,live,q.fetched_at,q.source_updated_at]);
  const row=rows.get(key)??{bookmaker:q.bookmaker,line,live,fetchedAt:q.fetched_at,sourceUpdatedAt:q.source_updated_at,over:[],under:[]};
  const side=q.side==="over"?row.over:row.under;
  if(!side.some(x=>x.quote_id===q.quote_id))side.push(q);
  rows.set(key,row);
 }
 return [...rows.values()].sort((a,b)=>a.bookmaker.localeCompare(b.bookmaker)||a.line-b.line||b.fetchedAt.localeCompare(a.fetchedAt));
}

export type ResearchSide="over"|"under";
export const RANK_MIN_OBSERVATIONS=5;
// Select independently of history, so we never hunt for the easiest historical threshold.
export function automaticComparisons(quotes:MarketQuote[],side:ResearchSide):ComparisonRow[]{
 const available=(r:ComparisonRow)=>r[side].length===1;
 const paired=(r:ComparisonRow)=>r.over.length===1&&r.under.length===1;
 const implied=(p:number)=>p<0?-p/(-p+100):100/(p+100);
 const balance=(r:ComparisonRow)=>paired(r)?Math.abs(implied(r.over[0].american_price)-implied(r.under[0].american_price)):available(r)?Math.abs(implied(r[side][0].american_price)-0.5):1;
 return compareQuotes(quotes).sort((a,b)=>Number(available(b))-Number(available(a))||
  Number(b.live===false)-Number(a.live===false)||
  Date.parse(b.fetchedAt)-Date.parse(a.fetchedAt)||
  Number(paired(b))-Number(paired(a))||balance(a)-balance(b)||
  a.bookmaker.localeCompare(b.bookmaker)||a.line-b.line);
}
export function rankCapturedHistory(quotes:MarketQuote[],values:unknown[],side:ResearchSide){
 const row=automaticComparisons(quotes,side)[0];
 if(!row||row[side].length!==1||row.live!==false)return null;
 const counts=recentCounts(values,row.line);
 if(counts.n<RANK_MIN_OBSERVATIONS)return null;
 return {rate:counts[side==="over"?"above":"below"]/counts.n,n:counts.n,line:row.line};
}
