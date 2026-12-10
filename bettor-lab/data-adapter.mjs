import {createHash} from 'node:crypto';
import {makeHistoryReader} from './history-evidence.mjs';

const digest = value => createHash('sha256').update(typeof value === "string" ? value : JSON.stringify(value)).digest('hex');
const id = value => typeof value === 'string' && value.length > 0 && value.length <= 150;
const timestamp = value => typeof value === 'string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(value) ? Date.parse(value) : NaN;
const metricMap = Object.freeze({pts:'points', reb:'rebounds', ast:'assists', fg3m:'threes', stl:'steals', blk:'blocks'});
const finite = value => typeof value === 'number' && Number.isFinite(value);
const reason = (code, detail) => ({code, detail});

/** Adapt only exact, timestamped local projections. Missing evidence stays missing. */
export function buildSnapshot({research, odds, context, asOf, sourceId, rawResearch, rawOdds, history} = {}) {
  const now = timestamp(asOf);
  if (!Number.isFinite(now) || !id(sourceId)) throw new Error('invalid snapshot time/source');
  const diagnostics = {sources:{}, joins:0, candidates:0, unavailable:[], rejected:[]};
  const candidates = [];
  const source = (name, object, stamp) => {
    const ms = timestamp(stamp);
    const valid = object && object.version === 1 && Number.isFinite(ms) && ms <= now;
    diagnostics.sources[name] = {state:valid ? 'available' : 'unavailable', timestamp:stamp ?? null, reason:valid ? null : 'missing, unsupported, or future-dated source'};
    return valid;
  };
  const nbaFeed = odds?.feeds?.find(f => f?.sport === 'basketball_nba');
  const researchOk = source('research', research, research?.generated_at);
  // odds.json carries fetched_at per feed; it has no root generated_at.
  const oddsOk = source('odds', odds, nbaFeed?.fetched_at);
  const contextOk = source('context', context, context?.generated_at);
  if (!researchOk || !oddsOk || !contextOk) {
    diagnostics.unavailable.push('one or more required projection sources are unavailable or future dated');
    return {asOf, sourceId, candidates, diagnostics};
  }
  for (const name of ['research','odds','context']) {
    const age = now - timestamp(diagnostics.sources[name].timestamp);
    if (age > 24 * 60 * 60 * 1000) {
      diagnostics.sources[name] = {...diagnostics.sources[name], state:'stale', reason:'projection is over 24 hours old'};
      diagnostics.unavailable.push(`${name} projection is stale`);
    }
  }
  if (diagnostics.unavailable.length) return {asOf, sourceId, candidates, diagnostics};
  if (context.odds_sha256 !== digest(rawOdds ?? odds) || context.research_sha256 !== digest(rawResearch ?? research)) {
    diagnostics.unavailable.push('price-context source hashes do not match research and odds projections');
    diagnostics.sources.context = {...diagnostics.sources.context, state:'mismatched', reason:'source hash mismatch'};
    return {asOf, sourceId, candidates, diagnostics};
  }
  const historyReader=makeHistoryReader({history,rawResearch,research,asOf});
  diagnostics.sources.history={state:historyReader.state,timestamp:historyReader.timestamp??null,reason:historyReader.reason??null};
  diagnostics.historyMatched=0;
  diagnostics.workloadMatched=0;
  const events = new Map((research.events ?? []).filter(e => e?.league === 'NBA' && id(e.event_id)).map(e => [e.event_id,e]));
  const contextEvents = new Map((context.events ?? []).filter(e => e?.league === 'NBA' && id(e.event_id)).map(e => [e.event_id,e]));
  const rows = (odds.feeds ?? []).filter(f => f?.sport === 'basketball_nba').flatMap(f => f.rows ?? []);
  for (const q of rows) {
    const event = events.get(q?.event_id), ce = contextEvents.get(q?.event_id);
    if (!event || !ce) { diagnostics.rejected.push(reason('event_mismatch','quote event has no exact research and context event')); continue; }
    const playerId = q.player_id;
    if (!id(playerId)) { diagnostics.rejected.push(reason('missing_player_identity','quote has no exact player ID')); continue; }
    const roster = (event.players ?? []).filter(p => p.provider_player_id === playerId);
    const priced = (ce.players ?? []).filter(p => p.provider_player_id === playerId);
    if (roster.length !== 1 || priced.length !== 1 || !id(roster[0]?.historical_player_id) || roster[0].historical_player_id !== priced[0]?.historical_player_id) {
      diagnostics.rejected.push(reason('player_identity_mismatch','provider and historical player identities do not join uniquely')); continue;
    }
    const metric = metricMap[q.metric];
    if (!metric || !['over','under'].includes(q.side) || !id(q.quote_id) || !id(q.bookmaker) || !finite(Number(q.line)) || !finite(q.american_price)) {
      diagnostics.rejected.push(reason('unsupported_quote','quote lacks supported market semantics or provenance')); continue;
    }
    diagnostics.joins++;
    const player = priced[0], perf = player.performance?.[q.metric] ?? player.performance?.[metric], observations = player.recent_observations;
    const seen = Array.isArray(observations) ? observations.filter(o => o?.date < player.history_as_of_exclusive && finite(o?.metrics?.[q.metric] ?? o?.metrics?.[metric])) : [];
    const historical=historyReader.get(event,roster[0],q.metric,Number(q.line),q.side);
    if(historical)diagnostics.historyMatched++;
    if(historical?.minutesStability!==null&&historical?.minutesStability!==undefined)diagnostics.workloadMatched++;
    const recentN = seen.length, recentHits = seen.filter(o => q.side === 'over' ? (o.metrics[q.metric] ?? o.metrics[metric]) > Number(q.line) : (o.metrics[q.metric] ?? o.metrics[metric]) < Number(q.line)).length;
    const seasonN = historical?.seasonN??perf?.season?.n;
    const seasonHits = historical?.seasonHits??null;
    const availability = {state:'unavailable', reason:'saved lineup/injury projections do not establish point-in-time active availability'};
    const quoteTime = q.source_updated_at || q.fetched_at;
    const cutoff = player.history_as_of_exclusive;
    const evidenceAt = historical&&timestamp(historyReader.timestamp)>timestamp(context.generated_at)?historyReader.timestamp:context.generated_at;
    const odds = q.american_price > 0 ? 1 + q.american_price / 100 : 1 + 100 / Math.abs(q.american_price);
    const candidate = {
      league:'NBA', eventId:q.event_id, playerId, metric, side:q.side, line:Number(q.line), odds,
      book:q.bookmaker, quoteId:q.quote_id, evidenceId:`${sourceId}:${q.event_id}:${playerId}:${metric}`,
      startsAt:q.commence_time, quotedAt:quoteTime, evidenceAt,
      historyThrough:`${cutoff}T00:00:00Z`, identityVerified:true,
      availability:'unavailable', availabilityEvidence:availability,
      seasonN:Number.isInteger(seasonN) ? seasonN : null, seasonHits,
      recentN:historical?.recentN??recentN, recentHits:historical?.recentHits??recentHits, minutesStability:historical?.minutesStability??null, matchupScore:null,
      evidence:{historyCutoffExclusive:cutoff, seasonThresholdCounts:historical?"exact saved game rows":"unavailable in projections", availability, recentObservations:historical?.recentN??recentN,historyDigest:historical?historyReader.digest:null,minutesSummary:historical?.minutesSummary??null,opponentHistory:historical?.opponentHistory??null,lastObserved:historical?.lastObserved??null}
    };
    candidates.push(candidate);
    if (!Number.isInteger(seasonHits) || !Number.isInteger(seasonN) || candidate.recentN < 10) diagnostics.unavailable.push(`${q.event_id}/${playerId}/${metric}: insufficient exact-threshold history evidence`);
    diagnostics.unavailable.push(`${q.event_id}/${playerId}/${metric}: availability and normalized matchup evidence unavailable`);
  }
  diagnostics.candidates = candidates.length;
  return {asOf, sourceId, candidates, diagnostics};
}
