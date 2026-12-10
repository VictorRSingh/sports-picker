// Compare two retained provider captures; no selections, external requests, or archive changes.
import {readFile,writeFile} from 'node:fs/promises';
import {torontoDateTime} from './scheduler.mjs';
const [oldPath,newPath,out]=process.argv.slice(2);
if(!oldPath||!newPath||!out)throw Error('usage: node bettor-lab/v3-injury-refresh.mjs OLD_SOURCE.json FRESH_CAPTURE.json OUTPUT.json');
const old=JSON.parse(await readFile(oldPath,'utf8')).payload;
const fresh=JSON.parse(await readFile(newPath,'utf8'));
const now=Date.now(),time=x=>typeof x==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
if(!old||old.date!==fresh.date||fresh.date!==torontoDateTime(now).day||!Number.isFinite(time(fresh.generated_at))||time(fresh.generated_at)>now||now-time(fresh.generated_at)>3600000||time(old.generated_at)>time(fresh.generated_at))throw Error('invalid or stale capture');
function index(source){
 const asOf=time(source.generated_at),feed=source.injuries,rows=feed?.payload?.players;
 if(!Array.isArray(rows)||feed.payload.sport!=='basketball_nba'||feed.payload.count!==rows.length||!Number.isFinite(time(feed.fetched_at))||time(feed.fetched_at)>asOf||asOf-time(feed.fetched_at)>3600000)throw Error('invalid injury feed');
 const grouped=new Map();
 for(const r of rows){
  const start=time(r.official_game_at),reported=time(r.official_report_at);
  if(!Number.isFinite(start)||torontoDateTime(start).day!==source.date||typeof r.team_abbr!=='string'||!/^nba:\d+$/.test(r.player_id))continue;
  const k=JSON.stringify([r.player_id,r.team_abbr,start]),g=grouped.get(k)??[];
  g.push({status:['Out','Doubtful','Questionable','Probable','Available'].includes(r.official_status)&&Number.isFinite(reported)&&reported<=asOf&&asOf-reported<=3600000?r.official_status:'unknown',reportAt:r.official_report_at??null});
  grouped.set(k,g);
 }
 return new Map([...grouped].map(([k,rows])=>[k,new Set(rows.map(r=>r.status)).size===1?rows[0].status:'unknown']));
}
const before=index(old),after=index(fresh),changes=[];
const names=new Map();
for(const q of fresh.odds.rows){if(typeof q.provider_name==='string'&&q.player_id&&!/\([A-Z]{2,4}\)$/.test(q.provider_name))names.set(q.player_id,q.provider_name);}
for(const k of new Set([...before.keys(),...after.keys()])){
 const a=before.get(k)??'unknown',b=after.get(k)??'unknown';
 if(a===b)continue;
 const [playerId,team,start]=JSON.parse(k);
 changes.push({playerId,playerName:names.get(playerId)??null,team,startsAt:new Date(start).toISOString(),before:a,after:b});
}
changes.sort((a,b)=>a.startsAt.localeCompare(b.startsAt)||a.playerId.localeCompare(b.playerId));
const result={day:fresh.date,previousCapture:old.generated_at,currentCapture:fresh.generated_at,previousReported:before.size,currentReported:after.size,changes,scope:'Provider report changes only; missing or stale reports are unknown, not clearance.'};
await writeFile(out,JSON.stringify(result,null,2),{flag:'wx',mode:0o600});
console.log(JSON.stringify(result,null,2));
