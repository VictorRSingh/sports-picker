export type MarketQuote={quote_id:string;event_id:string;player_id:string|null;provider_name:string;metric:string;side:string;line:string;bookmaker:string;american_price:number;source_updated_at:string|null;fetched_at:string};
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
