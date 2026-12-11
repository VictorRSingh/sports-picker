import {createHash} from 'node:crypto';
export const VERSION = 'bl1-v1';
export const profiles = Object.freeze([
 {id:'conservative', legs:1, weights:[.45,.4,.15], floor:.65},
 {id:'balanced', legs:2, weights:[.4,.3,.3], floor:.60},
 {id:'high-risk', legs:4, weights:[.3,.3,.4], floor:.55},
 {id:'value', legs:1, weights:[.3,.3,.4], floor:.55},
 {id:'role-player', legs:2, weights:[.4,.5,.1], floor:.60},
 {id:'matchup', legs:2, weights:[.3,.2,.5], floor:.60},
 {id:'contrarian', legs:2, weights:[.4,.3,.3], floor:.60},
 {id:'control', legs:2, weights:[0,0,0], floor:0}
].map(p=>Object.freeze({...p,weights:Object.freeze(p.weights)})));
const hash = x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const unit = x=>typeof x==='number'&&Number.isFinite(x)&&x>=0&&x<=1;
const ts = x=>typeof x==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const id = x=>typeof x==='string'&&x.length>0&&x.length<=150;
const torontoDay = ms => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Toronto',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ms));
const count = x=>Number.isInteger(x)&&x>=0;
const market = c=>JSON.stringify([c.eventId,c.playerId,c.metric,c.line,c.side]);
const observationKey = c=>JSON.stringify([c.league,c.eventId,c.playerId,c.metric]);
function validate(c, now, cohort) {
 if(!c||!['eventId','playerId','metric','book','quoteId','evidenceId'].every(k=>id(c[k])))return 'missing identity/provenance';
 if(c.league!=='NBA'||!['over','under'].includes(c.side)||!Number.isFinite(c.line)||c.line<0||c.line%1!==.5)return 'unsupported market';
 if(!Number.isFinite(c.odds)||c.odds<=1||c.odds>1000)return 'invalid quote';
 if(!Number.isFinite(ts(c.startsAt))||ts(c.startsAt)<=now)return 'not future';
 if(torontoDay(ts(c.startsAt))!==torontoDay(now))return 'outside daily slate';
 if(!Number.isFinite(ts(c.quotedAt))||ts(c.quotedAt)>now||now-ts(c.quotedAt)>3600000)return 'stale/future quote';
 if(!Number.isFinite(ts(c.evidenceAt))||ts(c.evidenceAt)>now||!Number.isFinite(ts(c.historyThrough))||ts(c.historyThrough)>ts(c.evidenceAt))return 'invalid evidence cutoff';
 if(c.identityVerified!==true||(c.availability!=='available'&&!(cohort==='morning-v1'&&c.availability==='provisional'&&c.evidence?.expectedLineup===true&&c.evidence?.injuryConflict===false)))return 'identity or availability unresolved';
 if(!count(c.seasonN)||c.seasonN<15||!count(c.recentN)||c.recentN<10||c.recentN>c.seasonN||!count(c.seasonHits)||c.seasonHits>c.seasonN||!count(c.recentHits)||c.recentHits>c.recentN||c.recentHits>c.seasonHits||c.recentN-c.recentHits>c.seasonN-c.seasonHits)return 'insufficient or inconsistent history';
 if(!unit(c.minutesStability)||(!unit(c.matchupScore)&&!(cohort==="morning-v1"&&c.matchupScore===null)))return 'context missing';
 return null;
}
function rank(p,c,seed,cohort,v2=false){
 const historical=.65*c.seasonHits/c.seasonN+.35*c.recentHits/c.recentN;
 if(p.id==='role-player'&&c.role!=='role-player'&&!(v2&&c.evidence?.roleProxy==='limited-minutes'&&Number.isFinite(c.evidence?.recentMeanMinutes)&&c.evidence.recentMeanMinutes<=24))return null;
 if(p.id==='contrarian'&&c.side!=='under')return null;
 if(p.id==='control')return parseInt(hash([seed,market(c)]).slice(0,8),16)/0xffffffff;
 if(p.id==='value'){
  // Versioned morning paper experiment: market consensus is not model calibration.
  if(v2&&c.calibrationAccepted!==true&&c.evidence?.valueMethod==='leave-one-book-out-no-vig-v1'&&unit(c.evidence?.marketConsensusProbability)&&Number.isInteger(c.evidence?.referenceBookCount)&&c.evidence.referenceBookCount>=2){
   const edge=c.evidence.marketConsensusProbability-1/c.odds;
   return edge>=.02?edge:null;
  }
  // Only upstream, frozen, independently validated probability evidence qualifies.
  if(!unit(c.calibratedProbability)||c.calibrationAccepted!==true||!id(c.calibrationId)||!Number.isFinite(ts(c.calibrationAt))||ts(c.calibrationAt)>ts(c.evidenceAt))return null;
  const edge=c.calibratedProbability-1/c.odds;
  return edge>0?edge:null;
 }
 if(cohort==="morning-v1"&&p.id==="matchup"&&!unit(c.matchupScore))return null;
 const score=cohort==="morning-v1"&&c.matchupScore===null?(p.weights[0]*historical+p.weights[1]*c.minutesStability)/(p.weights[0]+p.weights[1]):p.weights[0]*historical+p.weights[1]*c.minutesStability+p.weights[2]*c.matchupScore;
 return score>=p.floor?score:null;
}
export function simulate(snapshot){
 const now=ts(snapshot?.asOf);
 if(!Number.isFinite(now)||!id(snapshot?.sourceId)||!Array.isArray(snapshot?.candidates))throw Error('invalid snapshot');
 const cohort=snapshot.cohort??"strict";
 const v2=snapshot.strategyVersion==='morning-strategies-v2';
 if(snapshot.strategyVersion!==undefined&&(!v2||cohort!=='morning-v1'))throw Error('unsupported strategy version');
 if(!["strict","morning-v1"].includes(cohort))throw Error("unsupported cohort");
 const seen=new Set(), eligible=[], excluded=[];
 for(const c of snapshot.candidates){
  const reason=validate(c,now,cohort);
  if(reason){excluded.push({quoteId:c?.quoteId??null,reason});continue;}
  const key=market(c);
  if(seen.has(key))throw Error('duplicate market: normalize to one frozen quote before simulation');
  seen.add(key);eligible.push(c);
 }
 eligible.sort((a,b)=>market(a).localeCompare(market(b)));
 const seed=hash([VERSION,snapshot.asOf,snapshot.sourceId]);
 const tickets=profiles.map(p=>{
  const ranked=eligible.map(c=>{
   if(v2&&p.id==='value'&&c.calibrationAccepted!==true&&c.evidence?.valueOffer){
    const offer=c.evidence.valueOffer,alt={...c,book:offer.book,odds:offer.odds,quoteId:offer.quoteId,quotedAt:offer.quotedAt};
    if(validate(alt,now,cohort)===null&&offer.referenceBooks?.every(r=>r.book!==alt.book))c=alt;
    else return {c,score:null};
   }
   return {c,score:rank(p,c,seed,cohort,v2)};
  }).filter(x=>x.score!==null).sort((a,b)=>b.score-a.score||market(a.c).localeCompare(market(b.c)));
  const distinct=new Set(ranked.map(x=>x.c.eventId)).size;
  const target=v2&&p.id==='high-risk'?Math.max(2,Math.min(p.legs,distinct)):p.legs;
  const legs=[], events=new Set();
  for(const {c,score} of ranked){
   if(events.has(c.eventId))continue;
   events.add(c.eventId);legs.push({...c,researchScore:score});if(legs.length===target)break;
  }
  const ready=legs.length===target;
  const reason=ready?'profile rules satisfied':!v2?'insufficient qualifying independent events':p.id==='value'&&!ranked.length?'no accepted calibrated probability or qualifying cross-book consensus edge':p.id==='role-player'&&!ranked.length?'no eligible bench or limited-minutes role candidates':p.id==='matchup'&&!ranked.length?'no qualifying opponent history (minimum three observations)':'only '+distinct+' qualifying independent games; requires '+target;
  return {profile:p.id,state:ready?'virtual-ticket':'no-bet',reason,stake:ready?1:0,legs:ready?legs:[],eligibleCount:ranked.length,combinedOdds:ready?legs.reduce((v,c)=>v*c.odds,1):null,...(v2?{requiredLegs:target,qualifyingGames:distinct}: {})};
 });
 return {version:VERSION,mode:'simulation-only',...(cohort==='morning-v1'?{cohort}:{}),...(v2?{strategyVersion:snapshot.strategyVersion}:{}),asOf:snapshot.asOf,sourceId:snapshot.sourceId,inputDigest:hash(snapshot),eligibleCount:eligible.length,excluded,tickets};
}
export function settle(run,observations){
 if(run?.version!==VERSION||run.mode!=='simulation-only'||!Array.isArray(observations))throw Error('invalid settlement input');
 const index=new Map();
 for(const o of observations){
  if(!o||!['league','eventId','playerId','metric'].every(k=>id(o[k])))throw Error('invalid observation identity');
  const k=observationKey(o);
  if(index.has(k))throw Error('duplicate observation');
  index.set(k,o);
 }
 return {runDigest:hash(run),mode:'simulation-only',tickets:run.tickets.map(t=>{
  if(t.state==='no-bet')return {...t,result:'no-bet',net:0};
  const legs=t.legs.map(c=>{
   const o=index.get(observationKey(c));
   const verified=o?.final===true&&o?.identityVerified===true&&o?.participation==='observed'&&id(o?.sourceId)&&Number.isFinite(ts(o?.observedAt))&&ts(o.observedAt)>=ts(c.startsAt)&&Number.isInteger(o?.value)&&o.value>=0;
   return {...c,result:verified?((c.side==='over'?o.value>c.line:o.value<c.line)?'win':'loss'):'unresolved',observation:verified?o:null};
  });
  const result=legs.some(c=>c.result==='unresolved')?'unresolved':legs.every(c=>c.result==='win')?'win':'loss';
  return {...t,legs,result,net:result==='unresolved'?null:result==='win'?t.stake*(t.combinedOdds-1):-t.stake};
 })};
}
export function summarize(reports){
 return profiles.map(p=>{
  const ts=reports.flatMap(r=>r.tickets).filter(t=>t.profile===p.id);
  const resolved=ts.filter(t=>['win','loss'].includes(t.result));
  const legs=ts.flatMap(t=>t.legs).filter(l=>['win','loss'].includes(l.result));
  const stake=resolved.reduce((s,t)=>s+t.stake,0),net=resolved.reduce((s,t)=>s+t.net,0);
  let equity=100,peak=100,drawdown=0;
  for(const t of resolved){equity+=t.net;peak=Math.max(peak,equity);drawdown=Math.max(drawdown,peak-equity);}
  return {profile:p.id,tickets:resolved.length,noBets:ts.filter(t=>t.result==='no-bet').length,unresolved:ts.filter(t=>t.result==='unresolved').length,legs:legs.length,legHitRate:legs.length?legs.filter(l=>l.result==='win').length/legs.length:null,ticketHitRate:resolved.length?resolved.filter(t=>t.result==='win').length/resolved.length:null,stake,net,roi:stake?net/stake:null,virtualEquity:equity,maxDrawdown:drawdown};
 });
}
