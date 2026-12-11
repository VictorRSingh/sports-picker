import {createHash,randomUUID} from 'node:crypto';
import {mkdir,readFile,writeFile,link,unlink} from 'node:fs/promises';
import {join} from 'node:path';
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const ts=x=>typeof x==='string'?Date.parse(x):NaN;
const names={points:'pts',rebounds:'reb',assists:'ast',threes:'fg3m',steals:'stl',blocks:'blk'};
export function comparePregame(run,source,asOf,eventIds){
 const now=ts(asOf),generated=ts(source?.generated_at);
 if(run?.cohort!=='morning-v1'||source?.version!==1||!Number.isFinite(now)||!Number.isFinite(generated)||generated>now||now-generated>3600000||!Array.isArray(eventIds)||!Array.isArray(source.odds?.rows)||!Array.isArray(source.lineups?.payload?.games)||!Array.isArray(source.injuries?.payload?.players))throw Error('invalid pregame evidence');
 if(['odds','lineups','injuries'].some(k=>!Number.isFinite(ts(source[k]?.fetched_at))||ts(source[k].fetched_at)>now||now-ts(source[k].fetched_at)>3600000))throw Error('stale pregame feed');
 const rows=[],seen=new Set();
 for(const l of run.tickets.flatMap(t=>t.legs??[])){
  if(!eventIds.includes(l.eventId)||now>=ts(l.startsAt)||now<ts(l.startsAt)-3600000||ts(run.asOf)>=now)continue;
  const key=JSON.stringify([l.eventId,l.playerId,l.metric,l.line,l.side,l.book]);if(seen.has(key))continue;seen.add(key);
  const games=source.lineups.payload.games.filter(g=>String(g.event_id)===l.eventId&&g.source_game_id===l.nbaGameId);
  const roster=games.length===1?games[0].teams.filter(t=>t.team_abbr===l.teamTricode).flatMap(t=>t.players.map(p=>({p,t}))).filter(({p})=>p.player_id===l.playerId):[];
  const injuries=source.injuries.payload.players.filter(p=>p.player_id===l.playerId&&p.team_abbr===l.teamTricode);
  const matching=source.odds.rows.filter(q=>q.event_id===l.eventId&&q.player_id===l.playerId&&q.metric===names[l.metric]&&q.side===l.side&&Number(q.line)===l.line&&q.bookmaker===l.book&&q.live===false&&q.home_team===l.homeTeam&&q.away_team===l.awayTeam&&ts(q.commence_time)===ts(l.startsAt)&&Number.isFinite(ts(q.source_updated_at))&&ts(q.source_updated_at)<=now&&now-ts(q.source_updated_at)<=3600000&&Number.isFinite(ts(q.fetched_at))&&ts(q.fetched_at)<=now&&now-ts(q.fetched_at)<=3600000&&ts(q.source_updated_at)<=ts(q.fetched_at)&&Number.isInteger(q.american_price)&&Math.abs(q.american_price)>=100);
  const q=matching.length===1?matching[0]:null;
  const observedOdds=q?(q.american_price>0?1+q.american_price/100:1+100/Math.abs(q.american_price)):null;
  rows.push({eventId:l.eventId,playerId:l.playerId,metric:l.metric,line:l.line,side:l.side,book:l.book,originalQuoteId:l.quoteId,originalOdds:l.odds,observedQuoteId:q?.quote_id??null,observedOdds,observedQuoteAt:q?.source_updated_at??null,lineup:roster.length===1?roster[0].p.status:'unknown',injuryReports:injuries.map(p=>({officialStatus:p.official_status??null,reportedAt:p.official_report_at??null})),scope:'point-in-time evidence only; not verified closing price or confirmation of participation'});
 }
 return {version:1,mode:'simulation-only',cohort:'morning-v1',runDigest:sha(run),sourceDigest:sha(source),asOf,eventIds:[...new Set(eventIds)].sort(),rows};
}
export async function storePregame(root,day,evidence){
 const dir=join(root,day,'pregame-evidence');await mkdir(dir,{recursive:true});
 const envelope={digest:sha(evidence),payload:evidence},file=join(dir,envelope.digest+'.json'),tmp=join(dir,randomUUID()+'.tmp');
 try{await writeFile(tmp,JSON.stringify(envelope),{flag:'wx'});try{await link(tmp,file);}catch(e){if(e.code!=='EEXIST')throw e;}}
 finally{await unlink(tmp).catch(e=>{if(e.code!=='ENOENT')throw e;});}
 return envelope.digest;
}
