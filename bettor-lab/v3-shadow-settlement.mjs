// Independent V3 research settlement. No provider calls or V2 modifications.
import {digest,evaluateShadow} from './v3-shadow.mjs';
import {torontoDateTime} from './scheduler.mjs';
const H=3600000, MAX_EVENTS=16;
const metrics=new Set(['points','rebounds','assists','threes','steals','blocks']);
const ts=x=>typeof x==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const number=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export function verifyArchive(envelope){
 const a=envelope?.payload, frozen=ts(a?.frozenAt);
 if(!a||!sha(envelope.digest)||envelope.digest!==digest(a)||a.version!=='v3-shadow-v1'||a.mode!=='research-only'||!Number.isFinite(frozen)||torontoDateTime(frozen).day!==a.day||!sha(a.sourceDigest)||!Array.isArray(a.rows)||!a.rows.length||a.rows.length>10000)throw Error('invalid frozen archive');
 const events=new Map(),seen=new Set(),nbaIds=new Map();
 for(const r of a.rows){
  if(!/^\d{1,24}$/.test(r.eventId??'')||!/^\d{10}$/.test(r.nbaGameId??'')||!/^nba:[1-9]\d*$/.test(r.playerId??'')||!metrics.has(r.metric)||!number(r.baseline)||!number(r.estimate)||typeof r.active!=='boolean'||!/^([A-Z]{2,3})$/.test(r.team??'')||!Array.isArray(r.injuries?.teammates)||typeof r.homeTeam!=='string'||!r.homeTeam||typeof r.awayTeam!=='string'||!r.awayTeam||r.homeTeam===r.awayTeam||!Number.isFinite(ts(r.startsAt))||ts(r.startsAt)-frozen<15*60000||torontoDateTime(ts(r.startsAt)).day!==a.day)throw Error('invalid frozen row');
  const key=JSON.stringify([r.eventId,r.playerId,r.metric]);if(seen.has(key))throw Error('duplicate frozen metric');seen.add(key);
  const e={eventId:r.eventId,homeTeam:r.homeTeam,awayTeam:r.awayTeam,startsAt:r.startsAt,nbaGameId:r.nbaGameId};
  if(events.has(r.eventId)&&digest(events.get(r.eventId))!==digest(e))throw Error('conflicting frozen event');
  if(nbaIds.has(r.nbaGameId)&&nbaIds.get(r.nbaGameId)!==r.eventId)throw Error('conflicting NBA game identity');
  events.set(r.eventId,e);nbaIds.set(r.nbaGameId,r.eventId);
 }
 if(events.size>MAX_EVENTS)throw Error('event cap exceeded');
 return {archive:a,events};
}
export function prepareRequest(envelope,asOf){
 const {archive,events}=verifyArchive(envelope),now=ts(asOf);
 if(!Number.isFinite(now)||now<ts(archive.frozenAt))throw Error('invalid request time');
 const due=[],notDue=[];
 for(const e of events.values()){
  if(now<ts(e.startsAt)+2*H){notDue.push(e.eventId);continue;}
  const {nbaGameId,...request}=e;due.push(request);
 }
 return {request:{events:due},summary:{archiveDigest:envelope.digest,asOf,totalEvents:events.size,dueEvents:due.length,notDueEvents:notDue.length,notDue}};
}
export function settle(envelope,batches,asOf){
 const {archive,events}=verifyArchive(envelope),now=ts(asOf);
 if(!Number.isFinite(now)||now<ts(archive.frozenAt)||!Array.isArray(batches)||!batches.length||batches.length>16)throw Error('invalid settlement input');
 const accepted=new Map(),rejected={},batchDigests=new Set();
 const reject=k=>rejected[k]=(rejected[k]??0)+1;
 let latest=ts(archive.frozenAt);
 for(const b of batches){
  const observed=ts(b?.observedAt);
  if(b?.version!==1||b.source!=='PropLine API'||!Number.isFinite(observed)||observed>now||observed<=ts(archive.frozenAt)||!Array.isArray(b.events)||b.events.length>MAX_EVENTS)throw Error('invalid provider batch');
  const bd=digest(b);if(batchDigests.has(bd))continue;batchDigests.add(bd);latest=Math.max(latest,observed);
  const seen=new Set();
  for(const e of b.events){
   if(seen.has(e.eventId))throw Error('duplicate provider event');seen.add(e.eventId);
   const f=events.get(e.eventId);
   if(!f)throw Error('provider event not in frozen archive');
   const start=ts(e.startsAt);
   if(e.status!=='final'||e.homeTeam!==f.homeTeam||e.awayTeam!==f.awayTeam||!Number.isFinite(start)||Math.abs(start-ts(f.startsAt))>1800000||observed<Math.max(start,ts(f.startsAt))+2*H||!sha(e.sourceSha256)||!Array.isArray(e.players)||!/^([A-Z]{2,3})$/.test(e.homeTricode??'')||!/^([A-Z]{2,3})$/.test(e.awayTricode??'')||e.homeTricode===e.awayTricode){reject('invalid final event metadata');continue;}
   const players=new Set();let ambiguous=false;
   for(const p of e.players){
    if(!/^nba:[1-9]\d*$/.test(p.playerId??'')||players.has(p.playerId)||![e.homeTricode,e.awayTricode].includes(p.team)||!number(p.minutes)||p.minutes>80){ambiguous=true;break;}
    players.add(p.playerId);
   }
   if(ambiguous){reject('ambiguous or invalid final roster');continue;}
   // Compare whole normalized event, not just provider's source digest.
   if(accepted.has(e.eventId)&&digest(accepted.get(e.eventId))!==digest(e))throw Error('conflicting final event evidence');
   accepted.set(e.eventId,e);
  }
 }
 const rows=[],unresolved={};const miss=k=>unresolved[k]=(unresolved[k]??0)+1;
 for(const r of archive.rows){
  const e=accepted.get(r.eventId);
  if(!e){miss('final event unavailable');continue;}
  const p=e.players.find(p=>p.playerId===r.playerId);
  if(!p||p.team!==r.team||p.minutes<=0){miss('unverified participation or team');continue;}
  if(!Number.isSafeInteger(p.metrics?.[r.metric])||p.metrics[r.metric]<0){miss('missing or invalid metric');continue;}
  rows.push(r);
 }
 // Only pass identity-validated rows to the existing research score function.
 const merged={version:1,source:'PropLine API',observedAt:new Date(latest).toISOString(),events:[...accepted.values()]};
 const evaluated=evaluateShadow({...archive,rows},merged);
 if(Object.keys(evaluated.unresolved).length)throw Error('unexpected downstream unresolved rows');
 return {version:'v3-shadow-settlement-v1',mode:'research-only',day:archive.day,archiveDigest:envelope.digest,batchDigests:[...batchDigests],asOf,observedAt:merged.observedAt,frozenRows:archive.rows.length,settledRows:rows.length,unresolvedRows:archive.rows.length-rows.length,eventsTotal:events.size,finalEvents:accepted.size,rejectedEvents:rejected,unresolved,scores:evaluated.scores,scope:'partial or complete paired research evaluation conditional on observed participation; no V2 modification or wagering; no actual tip verification'};
}
