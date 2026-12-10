import {createHash} from 'node:crypto';
import {profiles} from './engine.mjs';
import {adaptiveLine,ADAPTIVE_METHOD} from './adaptive-line.mjs';
const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export const PROTOCOL=Object.freeze({version:'retro-v1',start:'2026-11-07',end:'2026-12-06',thresholds:{pts:14.5,reb:4.5,ast:3.5,fg3m:1.5,stl:.5,blk:.5},minimumHistory:15,recent:10,rosterMaxAgeDays:14,roleProxy:'last-ten mean minutes 12–26',matchupMinimum:3,scope:'Retrospective fixed-stat thresholds, not sportsbook markets. Completed-game slate reconstructed after the fact; roster inferred from previous appearances, not verified availability. No actual odds, ROI, or historical point-in-time data vintage.'});
const days=(a,b)=>(Date.parse(a)-Date.parse(b))/86400000;
const valid=r=>r.participation==='observed'&&['both','propline_only','luma_only'].includes(r.identity_status)&&/^\d+$/.test(r.player_id)&&Number.isFinite(r.workload)&&r.workload>0;
const stat=(r,m)=>Number.isSafeInteger(r.metrics?.[m])&&r.metrics[m]>=0;
const hit=(v,line,side)=>side==='over'?v>line:v<line;
const ident=c=>JSON.stringify([c.gameId,c.playerId,c.metric,c.side]);
const resultKey=(g,p)=>JSON.stringify([g,p]);
function score(p,c,day){
 if(p.id==='frequency-baseline')return .65*c.seasonRate+.35*c.recentRate;
 if(p.id==='value')return null;
 if(p.id==='role-player'&&!c.roleProxy)return null;
 if(p.id==='contrarian'&&c.side!=='under')return null;
 if(p.id==='control')return parseInt(sha(['retro-v1',day,ident(c)]).slice(0,8),16)/0xffffffff;
 if(p.id==='matchup'&&c.matchup===null)return null;
 const h=.65*c.seasonRate+.35*c.recentRate,[a,b,m]=p.weights;
 const s=c.matchup===null?(a*h+b*c.stability)/(a+b):a*h+b*c.stability+m*c.matchup;
 return s>=p.floor?s:null;
}
export const ADAPTIVE_PROTOCOL=Object.freeze({...PROTOCOL,version:'retro-v2',thresholds:null,metrics:Object.keys(PROTOCOL.thresholds),adaptiveMethod:ADAPTIVE_METHOD,scope:'Retrospective adaptive half-point thresholds, not actual sportsbook markets. Same completed-game slate reconstructed after the fact; roster inferred from earlier appearances. No historical point-in-time data vintage, verified availability, prices, ROI or independent opponent-defense data.'});
export function replay(input,{detailed=false,adaptive=false}={}){
 if(input?.version!==1||input.source!=='sports_research.nba_games'||input.endExclusive!=='2026-12-07'||!Array.isArray(input.rows))throw Error('invalid historical export');
 const rows=[...input.rows].sort((a,b)=>a.game_date.localeCompare(b.game_date)||a.game_id.localeCompare(b.game_id)||a.player_id.localeCompare(b.player_id)||a.team.localeCompare(b.team)), byDate=new Map(), identities=new Set();
 for(const r of rows){
  if(!r||typeof r.game_id!=='string'||typeof r.player_id!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(r.game_date)||r.game_date>=input.endExclusive||typeof r.team!=='string'||typeof r.opponent!=='string'||r.team===r.opponent)throw Error('invalid historical row');
  const k=JSON.stringify([r.game_id,r.player_id,r.team]);if(identities.has(k))throw Error('duplicate historical row');identities.add(k);
  if(!byDate.has(r.game_date))byDate.set(r.game_date,[]);byDate.get(r.game_date).push(r);
 }
 const history=new Map(),daily=[],comparisonProfiles=[...profiles,{id:"frequency-baseline",legs:2}];
 function add(r){if(!valid(r))return;const h=history.get(r.player_id)??[];h.push(r);history.set(r.player_id,h);}
 for(const date of [...byDate.keys()].filter(x=>x<PROTOCOL.start).sort())for(const r of byDate.get(date))add(r);
 for(let i=0;i<=days(PROTOCOL.end,PROTOCOL.start);i++){
  const day=new Date(Date.parse(PROTOCOL.start)+i*86400000).toISOString().slice(0,10), actual=byDate.get(day)??[];
  const games=new Map(),outcomes=new Map();
  for(const r of actual){
   if(!games.has(r.game_id))games.set(r.game_id,new Set());games.get(r.game_id).add(r.team+'|'+r.opponent);
   const k=resultKey(r.game_id,r.player_id), prior=outcomes.get(k);outcomes.set(k,prior===undefined?r:null);
  }
  const slate=[...games].filter(([id,t])=>{const pairs=[...t];return pairs.length===2&&pairs[0].split('|').reverse().join('|')===pairs[1];}).map(([id,t])=>({id,teams:[...t].map(x=>x.split('|')[0]).sort()})).sort((a,b)=>a.id.localeCompare(b.id));
  const candidates=[];
  for(const [playerId,h] of history){
   const last=h.at(-1);if(days(day,last.game_date)>PROTOCOL.rosterMaxAgeDays||last.game_date>=day)continue;
   const same=h.filter(r=>r.team===last.team),recent=same.slice(-10);
   if(same.length<15||recent.length!==10||new Set(recent.map(r=>r.game_id)).size!==10)continue;
   const mean=recent.reduce((s,r)=>s+r.workload,0)/10,sd=Math.sqrt(recent.reduce((s,r)=>s+(r.workload-mean)**2,0)/10);
   for(const g of slate.filter(g=>g.teams.includes(last.team))){
    const opponent=g.teams.find(t=>t!==last.team);
    for(const [metric,fixedLine] of Object.entries(PROTOCOL.thresholds)){
     const season=same.filter(r=>stat(r,metric));if(season.length<15||!recent.every(r=>stat(r,metric)))continue;
     const lineEvidence=adaptive?adaptiveLine(season,recent,metric):null;
     const line=lineEvidence?.line??fixedLine;
     const vs=season.filter(r=>r.opponent===opponent);
     for(const side of ['over','under']){
      const rate=arr=>arr.filter(r=>hit(r.metrics[metric],line,side)).length/arr.length;
      candidates.push({gameId:g.id,playerId,team:last.team,metric,line,side,seasonRate:rate(season),recentRate:rate(recent),stability:Math.max(0,1-sd/mean),matchup:vs.length>=3?rate(vs):null,roleProxy:mean>=12&&mean<=26,...(adaptive?{lineEvidence}:{})});
     }
    }
   }
  }
  const results=comparisonProfiles.map(p=>{
   const ranked=candidates.map(c=>({c,s:score(p,c,day)})).filter(x=>x.s!==null).sort((a,b)=>b.s-a.s||ident(a.c).localeCompare(ident(b.c)));
   const chosen=[],used=new Set();
   for(const {c} of ranked){if(used.has(c.gameId))continue;chosen.push(c);used.add(c.gameId);if(chosen.length===p.legs)break;}
   if(chosen.length<p.legs){
    const reason=p.id==='value'?'Historical prices and accepted calibration unavailable':!games.size?'No recorded games for this date':!slate.length?'No unambiguous recorded game identities':!candidates.length?'No candidate with sufficient prior same-team history':p.id==='matchup'&&!ranked.length?'Insufficient opponent-specific history or score below cutoff':p.id==='role-player'&&!ranked.length?'No qualifying historical minutes-role proxy':!ranked.length?'No candidates passed profile filters':'Insufficient qualifying distinct games';
    return {profile:p.id,state:'abstained',legs:0,correct:0,unresolved:0,...(detailed?{reason,rankedCount:ranked.length,distinctGames:new Set(ranked.map(x=>x.c.gameId)).size,selections:[]}: {})};
   }
   let correct=0,unresolved=0;
   for(const c of chosen){const r=outcomes.get(resultKey(c.gameId,c.playerId));if(!r||r.team!==c.team||!valid(r)||!stat(r,c.metric))unresolved++;else if(hit(r.metrics[c.metric],c.line,c.side))correct++;}
   const selections=detailed?chosen.map(c=>{
    const prior=history.get(c.playerId).filter(r=>r.team===c.team),recent=prior.slice(-10),season=prior.filter(r=>stat(r,c.metric));
    const opponent=slate.find(g=>g.id===c.gameId).teams.find(t=>t!==c.team),vs=season.filter(r=>r.opponent===opponent);
    const actual=outcomes.get(resultKey(c.gameId,c.playerId)),observed=actual&&actual.team===c.team&&valid(actual)&&stat(actual,c.metric)?actual.metrics[c.metric]:null;
    return {...c,opponent,seasonN:season.length,recentN:recent.length,opponentN:vs.length,meanMinutes:recent.reduce((s,r)=>s+r.workload,0)/recent.length,score:score(p,c,day),scoreKind:p.id==='control'?'deterministic random rank':p.id==='frequency-baseline'?'historical frequency blend':'heuristic research score',weights:p.weights??null,minimumScore:p.floor??null,observed,result:observed===null?'unresolved':hit(observed,c.line,c.side)?'correct':'incorrect',outcomeReason:observed===null?'Missing, conflicting, or nonparticipating outcome row':null};
   }):undefined;
   return {profile:p.id,state:unresolved?'unresolved':correct===chosen.length?'correct':'incorrect',legs:chosen.length,correct,unresolved,...(detailed?{reason:'Profile filters met; distinct games selected by frozen rank and tie-break',rankedCount:ranked.length,distinctGames:new Set(ranked.map(x=>x.c.gameId)).size,selections}: {})};
  });
  daily.push({day,recordedGames:games.size,eligibleGames:slate.length,candidates:candidates.length,candidateDigest:sha(candidates),results});
  // No outcomes from the evaluation date enter the history until all profiles are evaluated.
  for(const r of actual)add(r);
 }
 const summary=comparisonProfiles.map(p=>{
  const rr=daily.map(d=>d.results.find(r=>r.profile===p.id)),n=rr.filter(r=>['correct','incorrect'].includes(r.state)).length,correct=rr.filter(r=>r.state==='correct').length,legs=rr.reduce((s,r)=>s+r.legs-r.unresolved,0),legCorrect=rr.reduce((s,r)=>s+r.correct,0);
  return {profile:p.id,days:daily.length,resolved:n,correct,abstained:rr.filter(r=>r.state==='abstained').length,unresolved:rr.filter(r=>r.state==='unresolved').length,resolvedLegs:legs,correctLegs:legCorrect,unresolvedLegs:rr.reduce((s,r)=>s+r.unresolved,0),ticketAccuracy:n?correct/n:null,legAccuracy:legs?legCorrect/legs:null};
 });
 return {protocol:adaptive?ADAPTIVE_PROTOCOL:PROTOCOL,inputDigest:sha(input),recordedDays:daily.filter(d=>d.recordedGames>0).length,recordedGames:daily.reduce((s,d)=>s+d.recordedGames,0),daily,summary};
}
