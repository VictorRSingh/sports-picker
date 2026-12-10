// Offline adapter for retained NBA liveData-shaped records. Inputs are assertions,
// not authenticated provider responses; see BL4.md.
const METRICS = Object.freeze({
  points: 'points', pts: 'points',
  rebounds: 'reboundsTotal', reb: 'reboundsTotal',
  assists: 'assists', ast: 'assists',
  threes: 'threePointersMade', threePointersMade: 'threePointersMade', fg3m: 'threePointersMade', steals:'steals', blocks:'blocks'
});
const isoMs = v => typeof v === 'string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(v) ? Date.parse(v) : NaN;
const validId = v => (typeof v === 'string' && v.length > 0) || (Number.isSafeInteger(v) && v >= 0);
const teamName = t => typeof t?.teamCity === 'string' && typeof t?.teamName === 'string'
  ? `${t.teamCity} ${t.teamName}`.trim().toLocaleLowerCase('en-US') : null;
const sameStart = (actual, expected) => Number.isFinite(actual) && Number.isFinite(expected) && Math.abs(actual - expected) <= 30 * 60 * 1000;

function gameParts(boxscores, playByPlay, gameId) {
  const boxes = Array.isArray(boxscores) ? boxscores : [boxscores];
  const pbps = Array.isArray(playByPlay) ? playByPlay : [playByPlay];
  const bs = boxes.filter(x => String(x?.game?.gameId ?? '') === String(gameId));
  const ps = pbps.filter(x => String(x?.game?.gameId ?? '') === String(gameId));
  return { bs, ps };
}

/**
 * Translate retained NBA box score and play-by-play objects into engine observations.
 * A run leg must carry nbaGameId, teamTricode, startsAt, and identityVerified:true.
 * Optional homeTeam/awayTeam labels are checked against the official feed fields.
 */
export function buildObservations({run, boxscores, playByPlay, asOf}) {
  if (!run || run.version !== 'bl1-v1' || run.mode !== 'simulation-only' || !Array.isArray(run.tickets) || !Array.isArray(boxscores) || !Array.isArray(playByPlay) || !Number.isFinite(isoMs(asOf))) {
    throw new TypeError('invalid adapter input');
  }
  const observations = [], diagnostics = [];
  const legs = run.tickets.flatMap(t => Array.isArray(t.legs) ? t.legs : []);
  const seen = new Set();
  for (const leg of legs) {
    const identify = {eventId: leg.eventId ?? null, playerId: leg.playerId ?? null, metric: leg.metric ?? null};
    const reject = reason => diagnostics.push({...identify, state: 'unresolved', reason});
    const key = JSON.stringify([identify.eventId, identify.playerId, identify.metric]);
    if (seen.has(key)) continue;
    seen.add(key);
    if (!['eventId','playerId','metric'].every(k => validId(leg[k])) || leg.league !== 'NBA' || leg.identityVerified !== true || !validId(leg.nbaGameId) || typeof leg.teamTricode !== 'string' || !leg.teamTricode || !Number.isFinite(isoMs(leg.startsAt))) {
      reject('leg lacks explicit verified NBA game, team, player, or start identity'); continue;
    }
    const statKey = METRICS[leg.metric];
    if (!statKey) { reject('unsupported or ambiguous stat definition'); continue; }
    const {bs, ps} = gameParts(boxscores, playByPlay, leg.nbaGameId);
    if (bs.length !== 1 || ps.length !== 1) { reject('box score or play-by-play missing/ambiguous for NBA game ID'); continue; }
    const g = bs[0].game, p = ps[0].game;
    if (String(g.gameId) !== String(p.gameId)) { reject('box score and play-by-play game IDs disagree'); continue; }
    if (g.gameStatus !== 3) { reject(g.gameStatus === 1 || g.gameStatus === 2 ? 'game not officially final' : 'postponed, cancelled, or unknown game status'); continue; }
    const homes = teamName(g.homeTeam), aways = teamName(g.awayTeam);
    if (!homes || !aways || homes === aways || ![g.homeTeam?.teamTricode, g.awayTeam?.teamTricode].includes(leg.teamTricode)) { reject('event/team identity missing or conflicting'); continue; }
    if ((leg.homeTeam && leg.homeTeam.toLocaleLowerCase('en-US') !== homes) || (leg.awayTeam && leg.awayTeam.toLocaleLowerCase('en-US') !== aways)) { reject('home/away team identity conflicts with box score'); continue; }
    const scheduled = isoMs(g.gameTimeUTC), expected = isoMs(leg.startsAt);
    if (!sameStart(scheduled, expected)) { reject('scheduled start missing or differs by more than 30 minutes'); continue; }
    const starts = (p.actions ?? []).filter(a => a?.period === 1 && a?.actionType === 'period' && a?.subType === 'start' && typeof a?.timeActual === 'string');
    if (starts.length !== 1) { reject('actual game start missing or ambiguous'); continue; }
    const actualStart = isoMs(starts[0].timeActual), observedAt = isoMs(asOf);
    if (!Number.isFinite(actualStart) || actualStart >= observedAt || observedAt < scheduled - 30 * 60 * 1000) { reject('invalid actual start or observation timing'); continue; }
    const teams = [g.homeTeam, g.awayTeam].filter(t => t.teamTricode === leg.teamTricode);
    if (teams.length !== 1) { reject('team identity ambiguous'); continue; }
    const players = (teams[0].players ?? []).filter(x => String(x.personId) === String(leg.playerId).replace(/^nba:/,''));
    if (players.length !== 1) { reject(players.length ? 'player row ambiguous' : 'player row missing; participation unresolved'); continue; }
    const player = players[0];
    if (player.played !== '1') { reject('DNP or participation not verified'); continue; }
    const raw = player.statistics?.[statKey];
    const value = typeof raw === 'number' ? raw : (typeof raw === 'string' && raw.trim() !== '' ? Number(raw) : NaN);
    if (!Number.isSafeInteger(value) || value < 0) { reject('exact full-game statistic missing or invalid'); continue; }
    observations.push({league:'NBA',...identify, value, final: true, identityVerified: true, participation: 'observed', sourceId: `nba-liveData:${g.gameId}`, observedAt: new Date(observedAt).toISOString()});
    diagnostics.push({...identify, state: 'observed', reason: 'retained final box score and play-by-play checks passed', actualStart: new Date(actualStart).toISOString(), scheduledStart: new Date(scheduled).toISOString()});
  }
  return {observations, diagnostics};
}
