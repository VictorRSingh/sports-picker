import {createHash} from 'node:crypto';
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
const sha=x=>createHash('sha256').update(typeof x==='string'?x:JSON.stringify(x)).digest('hex');
const time=x=>typeof x==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const torontoDay=t=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(t));
const validDay=x=>typeof x==='string'&&dayPattern.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const num=x=>typeof x==='number'&&Number.isFinite(x);
const sameTeams=(a,b)=>Array.isArray(a)&&Array.isArray(b)&&a.length===2&&b.length===2&&new Set(a).size===2&&[...a].sort().join('|')===[...b].sort().join('|');
export function makeHistoryReader({history,rawResearch,research,asOf}){
 if(!history)return {state:'unavailable',reason:'full-season history export missing',get:()=>null};
 const cutoff=history.history_as_of_exclusive, now=time(asOf), captured=time(history.generated_at);
 if(history.version!==1||!validDay(cutoff)||!Number.isFinite(now)||!Number.isFinite(captured)||captured>now||now-captured>86400000||torontoDay(now)!==cutoff||history.research_sha256!==sha(rawResearch??research)||!Array.isArray(history.events)){
  return {state:'invalid',reason:'history snapshot cutoff, timestamp, or research hash mismatch',get:()=>null};
 }
 const events=new Map();
 for(const e of history.events){
  if(typeof e.event_id!=='string'||events.has(e.event_id)||e.date!==cutoff||!Array.isArray(e.players))return {state:'invalid',reason:'ambiguous event in history',get:()=>null};
  const players=new Map();
  for(const p of e.players){
   if(typeof p.player_id!=='string'||players.has(p.player_id)||!Array.isArray(p.rows))return {state:'invalid',reason:'ambiguous player in history',get:()=>null};
   const gameIds=new Set();
   for(const row of p.rows){
    if(!row||typeof row.game_id!=='string'||gameIds.has(row.game_id)||!validDay(row.date)||row.date>=cutoff||!row.metrics||typeof row.metrics!=='object'||Array.isArray(row.metrics))return {state:'invalid',reason:'invalid or duplicate historical game row',get:()=>null};
    gameIds.add(row.game_id);
   }
   players.set(p.player_id,p);
  }
  events.set(e.event_id,{event:e,players});
 }
 return {state:'available',timestamp:history.generated_at,digest:sha(history),get(event,roster,metric,line,side){
  const e=events.get(event.event_id), p=e?.players.get(roster.provider_player_id);
  if(!e||!p||event.game_date!==cutoff||!sameTeams(e.event.teams,event.teams)||p.historical_player_id!==roster.historical_player_id||p.team!==roster.team||!event.teams.includes(p.team)||!num(line)||!['over','under'].includes(side))return null;
  const rows=[...p.rows].sort((a,b)=>a.date.localeCompare(b.date)||a.game_id.localeCompare(b.game_id));
  const valid=r=>Number.isSafeInteger(r.metrics[metric])&&r.metrics[metric]>=0;
  const hit=r=>side==='over'?r.metrics[metric]>line:r.metrics[metric]<line;
  const season=rows.filter(valid), recent=rows.slice(-10).filter(valid);
  const minutes=rows.slice(-10).map(r=>r.minutes);
  let minutesStability=null, minutesSummary=null;
  if(minutes.length===10&&minutes.every(m=>num(m)&&m>0&&m<=80)){
   const mean=minutes.reduce((a,b)=>a+b,0)/minutes.length;
   const sd=Math.sqrt(minutes.reduce((s,m)=>s+(m-mean)**2,0)/minutes.length);
   minutesStability=Math.max(0,1-sd/mean);
   minutesSummary={n:10,mean,sd,definition:'max(0,1-population_sd/mean); descriptive consistency only'};
  }
  const opponent=event.teams.find(t=>t!==p.team);
  const versus=season.filter(r=>r.opponent===opponent);
  return {seasonN:season.length,seasonHits:season.filter(hit).length,recentN:recent.length,recentHits:recent.filter(hit).length,minutesStability,minutesSummary,opponentHistory:{opponent,n:versus.length,hits:versus.filter(hit).length},lastObserved:rows.at(-1)?.date??null};
 }};
}
