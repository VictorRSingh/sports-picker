import {createHash} from 'node:crypto';
import {torontoDateTime} from './scheduler.mjs';
import {selectMainLines,MAIN_LINE_POLICY} from './main-line.mjs';
const metrics={pts:'points',reb:'rebounds',ast:'assists',fg3m:'threes',stl:'steals',blk:'blocks'};
const time=x=>typeof x==='string'&&/T.*(?:Z|[+-]\d\d:\d\d)$/.test(x)?Date.parse(x):NaN;
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const unique=(rows,predicate)=>{const found=rows.filter(predicate);return found.length===1?found[0]:null;};
const fresh=(s,now)=>Number.isFinite(time(s))&&time(s)<=now&&now-time(s)<=3600000;
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
export function buildFreshSnapshot(source,asOf,{cohort="strict",strategyVersion,linePolicy}={}){ 
 if(!["strict","morning-v1"].includes(cohort))throw Error("unsupported cohort");
 const v2=strategyVersion==="morning-strategies-v2"&&cohort==="morning-v1";
 if(linePolicy!==undefined&&(linePolicy!==MAIN_LINE_POLICY||!v2))throw Error("unsupported main line policy");
 const now=time(asOf);
 if(!Number.isFinite(now)||source?.version!==1||!validDate(source.date)||torontoDateTime(now).day!==source.date||!fresh(source.generated_at,now))throw Error('invalid or stale source capture');
 const quotes=source.odds?.rows, games=source.lineups?.payload?.games, reports=source.injuries?.payload?.players;
 if(!Array.isArray(quotes)||!Array.isArray(games)||!Array.isArray(reports)||!Array.isArray(source.history)||!source.crosswalk||source.lineups.payload.sport!=='basketball_nba'||source.injuries.payload.sport!=='basketball_nba'||source.lineups.payload.count!==games.length||source.injuries.payload.count!==reports.length)throw Error('invalid source feeds');
 const diagnostics={quotes:quotes.length,joined:0,historyReady:0,workloadReady:0,matchupReady:0,confirmedLineup:0,availabilityReady:0,rejected:{},feedFreshness:{}};
 const reject=r=>{diagnostics.rejected[r]=(diagnostics.rejected[r]??0)+1;};
 for(const name of ['odds','lineups','injuries'])diagnostics.feedFreshness[name]=fresh(source[name].fetched_at,now);
 const candidates=[],sourceId=hash(source);
 if(!Object.values(diagnostics.feedFreshness).every(Boolean))return {asOf,sourceId,candidates,diagnostics,...(cohort==="morning-v1"?{cohort}:{})};
 const seen=new Map(), marketQuotes=new Map();
 for(const q of quotes){
  if(q?.sport!=='basketball_nba'||q.live!==false||!metrics[q.metric]||!['over','under'].includes(q.side)||typeof q.quote_id!=='string'||typeof q.bookmaker!=='string'||!Number.isInteger(q.american_price)||Math.abs(q.american_price)<100||typeof q.line!=='string'||!Number.isFinite(Number(q.line))||Number(q.line)<0||Number(q.line)%1!==.5||!fresh(q.fetched_at,now)||!fresh(q.source_updated_at,now)||time(q.source_updated_at)>time(q.fetched_at)||!Number.isFinite(time(q.commence_time))||time(q.commence_time)<=now||torontoDateTime(q.commence_time).day!==source.date){reject('unsupported, stale or non-pregame quote');continue;}
  const g=unique(games,e=>String(e.event_id)===q.event_id&&e.game_date===source.date);
  if(!g||!/^\d{10}$/.test(g.source_game_id??'')||!Array.isArray(g.teams)||g.teams.length!==2){reject('event identity unavailable');continue;}
  const home=unique(g.teams,t=>t.home===true&&t.team===q.home_team),away=unique(g.teams,t=>t.home===false&&t.team===q.away_team);
  if(!home||!away||home.team_abbr===away.team_abbr||!Array.isArray(home.players)||!Array.isArray(away.players)){reject('team identity conflict');continue;}
  const listed=g.teams.flatMap(t=>t.players.map(p=>({p,t}))).filter(({p})=>p.player_id===q.player_id);
  const hid=source.crosswalk[q.player_id];
  if(listed.length!==1||!/^nba:\d+$/.test(q.player_id??'')||typeof hid!=='string'||q.player_id!=='nba:'+hid){reject('player identity unavailable');continue;}
  const {p,t}=listed[0],team=t.team_abbr,opponent=t===home?away.team_abbr:home.team_abbr;
  diagnostics.joined++;
  const rows=source.history.filter(r=>r.player_id===hid&&r.team===team).sort((a,b)=>a.date.localeCompare(b.date)||a.game_id.localeCompare(b.game_id));
  if(rows.some(r=>!validDate(r.date)||r.date>=source.date||typeof r.game_id!=='string')||new Set(rows.map(r=>r.game_id)).size!==rows.length){reject('ambiguous or future history');continue;}
  const stat=r=>r.metrics?.[q.metric], valid=r=>Number.isSafeInteger(stat(r))&&stat(r)>=0,hit=r=>q.side==='over'?stat(r)>Number(q.line):stat(r)<Number(q.line);
  const current=v2?rows.filter(r=>!r.priorSeason):rows;
  const all=current.filter(valid),recent=current.slice(-10).filter(valid),versus=(v2?rows.filter(valid):all).filter(r=>r.opponent===opponent);
  const mins=current.slice(-10).map(r=>r.minutes);let minutesStability=null;
  if(mins.length===10&&mins.every(m=>typeof m==='number'&&Number.isFinite(m)&&m>0&&m<=80)){const mean=mins.reduce((a,b)=>a+b,0)/10;minutesStability=Math.max(0,1-Math.sqrt(mins.reduce((a,b)=>a+(b-mean)**2,0)/10)/mean);}
  // Explicit experimental descriptive score, not a forecast; small samples are left missing.
  const matchupScore=versus.length>=3?versus.filter(hit).length/versus.length:null;
  if(all.length>=15&&recent.length===10)diagnostics.historyReady++;
  if(minutesStability!==null)diagnostics.workloadReady++;
  if(matchupScore!==null)diagnostics.matchupReady++;
  const confirmed=p.status==='confirmed'&&t.status==='confirmed'&&fresh(p.since,now)&&fresh(t.updated_at,now);
  if(confirmed)diagnostics.confirmedLineup++;
  const injury=reports.filter(r=>r.player_id===q.player_id&&r.team_abbr===team);
  // Require explicit positive, event-bound availability; an absent injury row is unknown.
  const positive=injury.length===1&&injury[0].official_status==='Available'&&time(injury[0].official_game_at)===time(q.commence_time)&&fresh(injury[0].official_report_at,now)&&!['out','day_to_day','doubtful','questionable'].includes(injury[0].status_code);
  const available=confirmed&&positive;
  const blocked=injury.some(r=>!["Available"].includes(r.official_status)||["out","day_to_day","doubtful","questionable"].includes(r.status_code));
  const expected=["expected","confirmed"].includes(p.status)&&["expected","confirmed"].includes(t.status)&&Number.isFinite(time(p.since))&&time(p.since)<=now&&now-time(p.since)<=86400000&&Number.isFinite(time(t.updated_at))&&time(t.updated_at)<=now&&now-time(t.updated_at)<=86400000;
  const provisional=cohort==="morning-v1"&&expected&&!blocked&&!available;
  if(available)diagnostics.availabilityReady++;
  const odds=q.american_price>0?1+q.american_price/100:1+100/Math.abs(q.american_price);
  const c={league:'NBA',eventId:q.event_id,playerId:q.player_id,metric:metrics[q.metric],side:q.side,line:Number(q.line),odds,book:q.bookmaker,quoteId:q.quote_id,evidenceId:hash([sourceId,q.event_id,q.player_id,q.metric]),startsAt:q.commence_time,quotedAt:q.source_updated_at,evidenceAt:source.generated_at,historyThrough:source.date+'T00:00:00Z',identityVerified:true,availability:available?'available':provisional?'provisional':'unavailable',role:p.role==='bench'?'role-player':p.role,seasonN:all.length,seasonHits:all.filter(hit).length,recentN:recent.length,recentHits:recent.filter(hit).length,minutesStability,matchupScore,nbaGameId:g.source_game_id,teamTricode:team,homeTeam:q.home_team,awayTeam:q.away_team,evidence:{sourceDigest:sourceId,lineupStatus:p.status,confirmedLineup:confirmed,explicitAvailability:positive,expectedLineup:expected,injuryConflict:blocked,injuryEvidence:injury.length?"reported":"not-listed-unknown",opponentHistory:{n:versus.length,hits:versus.filter(hit).length},matchupDefinition:'same-team opponent threshold frequency, minimum 3 observations, not a forecast'}};
  if(v2){const mean=mins.length===10&&mins.every(m=>typeof m==='number'&&Number.isFinite(m)&&m>0&&m<=80)?mins.reduce((a,b)=>a+b,0)/10:null;
   if(typeof q.provider_name==='string')c.playerName=q.provider_name;
   c.evidence.recentMeanMinutes=mean;c.evidence.roleProxy=p.role==='starter'&&mean!==null&&mean<=24?'limited-minutes':null;
   c.evidence.matchupDefinition='same-team opponent threshold frequency across available current and prior seasons; minimum 3 observations, not a forecast';
   c.evidence.opponentHistory.priorN=versus.filter(r=>r.priorSeason===true).length;
  }
  // Fixed bookmaker precedence, not hindsight/price shopping; deduplicate equivalent markets.
  const key=JSON.stringify([c.eventId,c.playerId,c.metric,c.line,c.side]);
  const books=['draftkings','fanduel','betmgm','betrivers','bovada'];
  if(!books.includes(c.book)){reject('unsupported book');continue;}
  if(v2){const pairKey=JSON.stringify([c.eventId,c.playerId,c.metric,c.line]);const byBook=marketQuotes.get(pairKey)??new Map(),pair=byBook.get(c.book)??{};
   const prev=pair[c.side];if(!prev||time(c.quotedAt)>time(prev.quotedAt)||(c.quotedAt===prev.quotedAt&&c.quoteId<prev.quoteId))pair[c.side]=c;
   byBook.set(c.book,pair);marketQuotes.set(pairKey,byBook);
  }
  const old=seen.get(key);
  if(!old||books.indexOf(c.book)<books.indexOf(old.book)||(c.book===old.book&&(time(c.quotedAt)>time(old.quotedAt)||(c.quotedAt===old.quotedAt&&c.quoteId<old.quoteId))))seen.set(key,c);
 }
 candidates.push(...seen.values());diagnostics.uniqueMarkets=candidates.length;
 if(v2){for(const c of candidates){
  const pairKey=JSON.stringify([c.eventId,c.playerId,c.metric,c.line]),byBook=marketQuotes.get(pairKey)??new Map();
  const offers=[];
  for(const [book,ownPair] of byBook){
   const offer=ownPair[c.side];if(!offer)continue;
   const reference=[];
   for(const [other,pair] of byBook){if(other===book||!pair.over||!pair.under)continue;
    const over=1/pair.over.odds,under=1/pair.under.odds,total=over+under;
    if(total<.97||total>1.30)continue;
    reference.push({book:other,probability:(c.side==='over'?over:under)/total,overQuoteId:pair.over.quoteId,underQuoteId:pair.under.quoteId});
   }
   if(reference.length<2)continue;reference.sort((a,b)=>a.probability-b.probability||a.book.localeCompare(b.book));
   const mid=Math.floor(reference.length/2),prob=reference.length%2?reference[mid].probability:(reference[mid-1].probability+reference[mid].probability)/2;
   offers.push({book,odds:offer.odds,quoteId:offer.quoteId,quotedAt:offer.quotedAt,marketConsensusProbability:prob,referenceBookCount:reference.length,referenceBooks:reference});
  }
  offers.sort((a,b)=>(b.marketConsensusProbability-1/b.odds)-(a.marketConsensusProbability-1/a.odds)||a.book.localeCompare(b.book)||a.quoteId.localeCompare(b.quoteId));
  const best=offers[0];if(!best)continue;
  c.evidence.valueOffer=best;
  c.evidence.valueMethod='leave-one-book-out-no-vig-v1';c.evidence.marketConsensusProbability=best.marketConsensusProbability;c.evidence.referenceBookCount=best.referenceBookCount;c.evidence.referenceBooks=best.referenceBooks;
 }diagnostics.marketConsensusReady=candidates.filter(c=>c.evidence.referenceBookCount>=2).length;}
 const filtered=linePolicy===MAIN_LINE_POLICY?selectMainLines(candidates,marketQuotes):null;
 if(filtered)diagnostics.mainLine=filtered.diagnostics;
 return {asOf,sourceId,candidates:filtered?.candidates??candidates,diagnostics,...(cohort==="morning-v1"?{cohort}:{}),...(v2?{strategyVersion}: {}),...(filtered?{linePolicy}: {})};
}
