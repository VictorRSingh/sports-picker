// V3 research-only injury context. No score changes, odds changes, or ticket generation.
const statusMap=new Map([['Out','out'],['Doubtful','doubtful'],['Questionable','questionable'],['Probable','probable'],['Available','available']]);
const time=s=>typeof s==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(s)?Date.parse(s):NaN;
const id=s=>typeof s==='string'&&/^nba:\d+$/.test(s);
const fresh=(s,now,limit)=>Number.isFinite(time(s))&&time(s)<=now&&now-time(s)<=limit;
const HOUR=3600000;
export function buildInjuryContext(source,snapshot){
 const now=time(snapshot?.asOf),games=source?.lineups?.payload?.games,reports=source?.injuries?.payload?.players;
 if(!Number.isFinite(now)||!Array.isArray(snapshot?.candidates)||!Array.isArray(games)||!Array.isArray(reports)||source?.lineups?.payload?.sport!=='basketball_nba'||source?.injuries?.payload?.sport!=='basketball_nba'||source.lineups.payload.count!==games.length||source.injuries.payload.count!==reports.length)throw Error('invalid injury context inputs');
 const feedsFresh=fresh(source.injuries.fetched_at,now,HOUR)&&fresh(source.lineups.fetched_at,now,HOUR)&&fresh(source.generated_at,now,HOUR);
 const eventMap=new Map();
 for(const g of games){
  if(g.game_date!==source.date)continue;
  const key=String(g.event_id);
  if(eventMap.has(key))eventMap.set(key,null);else eventMap.set(key,g);
 }
 const contexts=new Map();
 const diagnostics={feedsFresh,playerEventContexts:0,unknownContexts:0,withReportedTeammateOut:0,withReportedOpponentOut:0,withUncertainTeammate:0,withUncertainOpponent:0,conflictingReportGroups:0};
 function forCandidate(c){
  const key=JSON.stringify([c.eventId,c.playerId]);
  if(contexts.has(key))return contexts.get(key);
  const g=eventMap.get(String(c.eventId)),start=time(c.startsAt);
  const result={eventId:c.eventId,playerId:c.playerId,state:'unknown',reason:null,ownStatus:'unknown',teammates:[],opponents:[],historicalAbsenceVerified:false,adjustmentApplied:false};
  const finish=()=>{contexts.set(key,result);diagnostics.playerEventContexts++;if(result.state==='unknown')diagnostics.unknownContexts++;return result;};
  if(!feedsFresh){result.reason='stale source feeds';return finish();}
  if(!g||!Array.isArray(g.teams)||g.teams.length!==2||!Number.isFinite(start)||start<=now||!id(c.playerId)){result.reason='unverified event identity';return finish();}
  const own=g.teams.filter(t=>t.team_abbr===c.teamTricode),other=g.teams.filter(t=>t.team_abbr!==c.teamTricode);
  if(own.length!==1||other.length!==1||!own[0].team_abbr||!other[0].team_abbr||!Array.isArray(own[0].players)||own[0].players.filter(p=>p.player_id===c.playerId).length!==1){result.reason='unverified roster identity';return finish();}
  // Reports are matched by team and exact event start, including absent players not on projected lineups.
  function entries(team){
   const grouped=new Map();
   for(const r of reports){
    if(r.team_abbr!==team||time(r.official_game_at)!==start||!id(r.player_id))continue;
    const group=grouped.get(r.player_id)??[];group.push(r);grouped.set(r.player_id,group);
   }
   return [...grouped].sort(([a],[b])=>a.localeCompare(b)).map(([playerId,rows])=>{
    const valid=rows.filter(r=>fresh(r.official_report_at,now,HOUR)&&statusMap.has(r.official_status));
    const states=new Set(valid.map(r=>statusMap.get(r.official_status)));
    let status='unknown',reason='missing or stale official status',reportAt=null;
    if(states.size===1&&valid.length===rows.length){status=[...states][0];reason=null;reportAt=valid.map(r=>r.official_report_at).sort().at(-1);}
    else if(states.size>1){reason='conflicting status reports';diagnostics.conflictingReportGroups++;}
    return {playerId,status,reportAt,reason};
   });
  }
  const ownRows=entries(own[0].team_abbr),oppRows=entries(other[0].team_abbr);
  result.ownStatus=ownRows.find(r=>r.playerId===c.playerId)?.status??'unknown';
  result.teammates=ownRows.filter(r=>r.playerId!==c.playerId);
  result.opponents=oppRows;
  result.state='reported-context-only';
  result.reason='Missing report is unknown; no injury impact or historical absence inferred.';
  if(result.teammates.some(r=>r.status==='out'))diagnostics.withReportedTeammateOut++;
  if(result.opponents.some(r=>r.status==='out'))diagnostics.withReportedOpponentOut++;
  if(result.teammates.some(r=>['doubtful','questionable','unknown'].includes(r.status)))diagnostics.withUncertainTeammate++;
  if(result.opponents.some(r=>['doubtful','questionable','unknown'].includes(r.status)))diagnostics.withUncertainOpponent++;
  return finish();
 }
 for(const c of snapshot.candidates)forCandidate(c);
 return {version:'v3-injury-context-v1',asOf:snapshot.asOf,sourceId:snapshot.sourceId,scope:'descriptive simulation research; report coverage is not confirmed availability or projected impact',diagnostics,contexts:[...contexts.values()]};
}
