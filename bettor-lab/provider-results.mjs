import {createHash} from 'node:crypto';
const time=x=>typeof x==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const metrics=new Set(['points','rebounds','assists','threes','steals','blocks']);
export function providerRequest(run){
 if(run?.mode!=='simulation-only'||run.cohort!=='morning-v1'||!Array.isArray(run.tickets)||!Number.isFinite(time(run.asOf)))throw Error('morning cohort required');
 const events=new Map();
 for(const l of run.tickets.flatMap(t=>t.legs??[])){
  if(l.league!=='NBA'||!/^\d{1,24}$/.test(l.eventId)||typeof l.homeTeam!=='string'||typeof l.awayTeam!=='string'||!Number.isFinite(time(l.startsAt))||time(l.startsAt)-time(run.asOf)<2*3600000)throw Error('invalid frozen morning event');
  const e={eventId:l.eventId,homeTeam:l.homeTeam,awayTeam:l.awayTeam,startsAt:l.startsAt};
  if(events.has(l.eventId)&&hash(events.get(l.eventId))!==hash(e))throw Error('conflicting event identity');
  events.set(l.eventId,e);
 }
 if(events.size>16)throw Error('event cap');
 return {events:[...events.values()]};
}
export function providerObservations(run,result,{now=new Date().toISOString()}={}){
 providerRequest(run);
 if(result?.version!==1||result.source!=='PropLine API'||!Array.isArray(result.events)||!Number.isFinite(time(result.observedAt))||time(result.observedAt)>time(now)||!Number.isFinite(time(now)))throw Error('invalid provider result');
 const observations=[],diagnostics=[],seen=new Set();
 for(const l of run.tickets.flatMap(t=>t.legs??[])){
  const key=JSON.stringify([l.eventId,l.playerId,l.metric]);if(seen.has(key))continue;seen.add(key);
  const reject=reason=>diagnostics.push({eventId:l.eventId,playerId:l.playerId,metric:l.metric,reason});
  const matches=result.events.filter(e=>e.eventId===l.eventId);
  if(matches.length!==1){reject('missing or ambiguous final');continue;}
  const e=matches[0];
  if(e.status!=='final'||e.homeTeam!==l.homeTeam||e.awayTeam!==l.awayTeam||!Number.isFinite(time(e.startsAt))||Math.abs(time(e.startsAt)-time(l.startsAt))>1800000||time(result.observedAt)<time(e.startsAt)+2*3600000||!Array.isArray(e.players)||!/^([a-f0-9]{64})$/.test(e.sourceSha256??'')||!metrics.has(l.metric)||l.identityVerified!==true||!/^nba:\d+$/.test(l.playerId)||![e.homeTricode,e.awayTricode].includes(l.teamTricode)){reject('final identity or timing mismatch');continue;}
  const players=e.players.filter(p=>p.playerId===l.playerId);
  if(players.length!==1||players[0].team!==l.teamTricode||!Number.isFinite(players[0].minutes)||players[0].minutes<=0){reject('DNP, missing, or ambiguous participation');continue;}
  const value=players[0].metrics?.[l.metric];
  if(!Number.isSafeInteger(value)||value<0){reject('invalid statistic');continue;}
  observations.push({league:'NBA',eventId:l.eventId,playerId:l.playerId,metric:l.metric,value,final:true,identityVerified:true,participation:'observed',sourceId:'propline:'+e.sourceSha256,observedAt:result.observedAt,actualStartVerified:false,scope:'provider final; actual start not independently verified'});
 }
 return {observations,diagnostics};
}
