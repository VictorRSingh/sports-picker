// Private prospective research. No odds, tickets, strategy changes or provider calls.
import {createHash} from 'node:crypto';
import {buildFreshSnapshot} from './fresh-source.mjs';
import {buildInjuryContext} from './v3-injury-context.mjs';
import {torontoDateTime} from './scheduler.mjs';
const H=3600000;
const MAX_LINEUP_AGE=24*H;
export const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const ts=x=>typeof x==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const fresh=(x,now)=>Number.isFinite(ts(x))&&ts(x)<=now&&now-ts(x)<=H;
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const valid=x=>typeof x==='number'&&Number.isFinite(x)&&x>=0;
const metrics={points:'pts',rebounds:'reb',assists:'ast',threes:'fg3m',steals:'stl',blocks:'blk'};
export function estimate(history,metric,day){
 const rows=[...history].sort((a,b)=>a.date.localeCompare(b.date)||a.game_id.localeCompare(b.game_id));
 if(rows.some(r=>!/^\d{4}-\d\d-\d\d$/.test(r.date)||r.date>=day||typeof r.game_id!=='string')||new Set(rows.map(r=>r.game_id)).size!==rows.length)throw Error('ambiguous or future training history');
 const observed=rows.filter(r=>valid(r.metrics?.[metric])).slice(-20);
 if(observed.length<10)return null;
 const baseline=mean(observed.map(r=>r.metrics[metric]));
 const paired=observed.filter(r=>valid(r.minutes)&&r.minutes>0&&r.minutes<=80);
 const recent=observed.slice(-10);
 if(paired.length!==observed.length||recent.length!==10)return {baseline,estimate:baseline,active:false,trainingN:observed.length,expectedMinutes:null};
 const expectedMinutes=mean(recent.map(r=>r.minutes));
 const rate=paired.reduce((s,r)=>s+r.metrics[metric],0)/paired.reduce((s,r)=>s+r.minutes,0);
 // Fixed 50% shrinkage toward the unadjusted mean; not tuned or approved for use.
 return {baseline,estimate:(baseline+rate*expectedMinutes)/2,active:true,trainingN:observed.length,expectedMinutes};
}
export function freezeShadow(source,asOf){
 const now=ts(asOf);
 if(!Number.isFinite(now)||source.date!==torontoDateTime(now).day||!fresh(source.generated_at,now)||!['odds','lineups','injuries'].every(k=>fresh(source[k]?.fetched_at,now)))throw Error('stale or invalid source');
 if(['odds','lineups','injuries'].some(k=>ts(source[k].fetched_at)>ts(source.generated_at)))throw Error('feed captured after source generation');
 if(source.injuries?.payload?.players?.some(r=>Number.isFinite(ts(r.official_report_at))&&ts(r.official_report_at)>ts(source.injuries.fetched_at)))throw Error('injury report after feed capture');
 const snapshot=buildFreshSnapshot(source,asOf,{cohort:'morning-v1',strategyVersion:'morning-strategies-v2'});
 const injury=buildInjuryContext(source,snapshot),contexts=new Map(injury.contexts.map(c=>[JSON.stringify([c.eventId,c.playerId]),c]));
 const starts=new Map();
 for(const c of snapshot.candidates){const set=starts.get(c.eventId)??new Set();set.add(ts(c.startsAt));starts.set(c.eventId,set);}
 const rows=[],seen=new Set(),rejected={};
 const reject=k=>{rejected[k]=(rejected[k]??0)+1;};
 for(const c of snapshot.candidates){
  const k=JSON.stringify([c.eventId,c.playerId,c.metric]);
  if(seen.has(k))continue;seen.add(k);
  if(starts.get(c.eventId).size!==1){reject('conflicting start');continue;}
  if(ts(c.startsAt)-now<15*60000){reject('too close to scheduled tip');continue;}
  if(c.evidence.injuryConflict){reject('own injury conflict');continue;}
  if(!c.evidence.expectedLineup){reject('missing expected lineup');continue;}
  const info=contexts.get(JSON.stringify([c.eventId,c.playerId]));
  if(!info||info.state==='unknown'||!['available','unknown','probable'].includes(info.ownStatus)){reject('unknown or conflicting injury context');continue;}
  const game=source.lineups.payload.games.find(g=>String(g.event_id)===c.eventId&&g.source_game_id===c.nbaGameId);
  const team=game?.teams.find(t=>t.team_abbr===c.teamTricode),player=team?.players.find(p=>p.player_id===c.playerId);
  if(!player){reject('missing lineup player');continue;}
  if(!Number.isFinite(ts(player.since))||!Number.isFinite(ts(team.updated_at))||ts(player.since)>ts(source.lineups.fetched_at)||ts(team.updated_at)>ts(source.lineups.fetched_at)){reject('invalid lineup timestamp');continue;}
  const playerAgeMs=now-ts(player.since),teamAgeMs=now-ts(team.updated_at);
  if(Math.max(playerAgeMs,teamAgeMs)>MAX_LINEUP_AGE){reject('lineup status older than 24 hours');continue;}
  // A fresh retrieval does not imply a recently changed lineup status.
  // Older published status is retained solely as provisional research metadata.
  const recency=playerAgeMs<=H&&teamAgeMs<=H?'recent-status':'older-status-provisional';
  const evidenceClass=recency==='recent-status'&&player.status==='confirmed'&&team.status==='confirmed'?'provider-reported-confirmed':'provisional';
  const history=source.history.filter(r=>r.player_id===source.crosswalk[c.playerId]&&r.team===c.teamTricode);
  const prediction=estimate(history,metrics[c.metric],source.date);if(!prediction){reject('insufficient historical sample');continue;}
  rows.push({eventId:c.eventId,nbaGameId:c.nbaGameId,startsAt:c.startsAt,homeTeam:c.homeTeam,awayTeam:c.awayTeam,team:c.teamTricode,playerId:c.playerId,metric:c.metric,lineup:{role:player.role,status:player.status,playerSince:player.since,teamStatus:team.status,teamUpdatedAt:team.updated_at,playerAgeMs,teamAgeMs,recency,evidenceClass},injuries:info,...prediction});
 }
 return {version:'v3-shadow-v1',mode:'research-only',day:source.date,frozenAt:asOf,sourceGeneratedAt:source.generated_at,sourceDigest:digest(source),feedFetchedAt:Object.fromEntries(['odds','lineups','injuries'].map(k=>[k,source[k].fetched_at])),lineupPolicy:'fresh-feed-bounded-status-v2',rows,diagnostics:{uniqueCandidateMetrics:seen.size,rejected,sourceDiagnostics:snapshot.diagnostics,injuryDiagnostics:injury.diagnostics},scope:'scheduled-start pregame capture; actual tip not verified; player participation conditional; workload hypothesis only; injury context for stratification; not V2 strategy or validated predictions'};
}
export function evaluateShadow(archive,results){
 if(archive?.version!=='v3-shadow-v1'||archive.mode!=='research-only'||!Array.isArray(archive.rows)||results?.version!==1||results.source!=='PropLine API'||!Array.isArray(results.events)||!Number.isFinite(ts(results.observedAt))||ts(results.observedAt)<=ts(archive.frozenAt))throw Error('invalid settlement inputs');
 const groups=new Map(),unresolved={};const miss=k=>unresolved[k]=(unresolved[k]??0)+1;
 for(const r of archive.rows){
  const events=results.events.filter(e=>e.eventId===r.eventId);
  if(events.length!==1){miss('missing or ambiguous final event');continue;}
  const e=events[0];
  if(e.status!=='final'||e.homeTeam!==r.homeTeam||e.awayTeam!==r.awayTeam||!Number.isFinite(ts(e.startsAt))||Math.abs(ts(e.startsAt)-ts(r.startsAt))>1800000||ts(results.observedAt)<ts(r.startsAt)+2*H||!Array.isArray(e.players)||!/^[a-f0-9]{64}$/.test(e.sourceSha256??'')){miss('final metadata mismatch');continue;}
  const p=e.players.filter(p=>p.playerId===r.playerId&&p.team===r.team);
  if(p.length!==1||!valid(p[0].minutes)||p[0].minutes<=0||!valid(p[0].metrics?.[r.metric])){miss('unverified participation or metric');continue;}
  const actual=p[0].metrics[r.metric],out=r.injuries.teammates.some(t=>t.status==='out');
  for(const k of [r.metric,r.metric+':'+(out?'reported-teammate-out':'no-reported-out-unknown-completeness'),r.metric+':lineup:'+ (r.lineup?.recency??'legacy-unclassified')]){
   const g=groups.get(k)??[];g.push({actual,baseline:r.baseline,estimate:r.estimate,active:r.active});groups.set(k,g);
  }
 }
 const scores={};
 for(const [k,g] of groups){const b=g.map(x=>x.baseline-x.actual),v=g.map(x=>x.estimate-x.actual);scores[k]={n:g.length,active:g.filter(x=>x.active).length,baselineMAE:mean(b.map(Math.abs)),variantMAE:mean(v.map(Math.abs)),baselineRMSE:Math.sqrt(mean(b.map(x=>x*x))),variantRMSE:Math.sqrt(mean(v.map(x=>x*x)))};}
 return {version:'v3-shadow-evaluation-v1',archiveDigest:digest(archive),resultsDigest:digest(results),observedAt:results.observedAt,unresolved,scores,scope:'paired conditional-on-participation research only; provider final evidence, not verified actual tip or causal injury impact'};
}
