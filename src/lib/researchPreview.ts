import { readFile, stat } from "node:fs/promises";

type JsonObject = Record<string, unknown>;
type Player = {
  provider_player_id: string; historical_player_id: string | null;
  provider_name: string | null; team: string; position: string | null;
  source_role: string | null; source_lineup_status: string | null;
  research_state: string; history_rows: number; max_metric_observations: number;
  injury_reports: unknown[]; injury_interpretation: string;
  performance: JsonObject; workload: JsonObject | null; recent_observations?: unknown;
};
type FeedFreshness = { fetched_at?: string };
type Event = {
  league: "NFL" | "NBA"; event_id: string; game_date: string; teams: string[];
  coverage: JsonObject; lineup_freshness: FeedFreshness; injury_freshness: FeedFreshness;
  history_as_of_exclusive: string; players: Player[];
};
type Projection = {
  version: 1; generated_at: string; scope: string;
  leagues: Record<string, {state: string; predictions_enabled: false; odds_enabled: false}>;
  events: Event[];
};
type Result = { status: number; body: JsonObject };
const leagues = new Set(["NFL","NBA","NHL","MLB"]);
const eventId = /^[0-9]{1,24}$/;
const playerId = /^(nba|espn):[0-9]{1,24}$/;
const date = /^\d{4}-\d{2}-\d{2}$/;
const failure = (status: number, error: string): Result => ({ status, body: {error} });
const ok = (body: JsonObject): Result => ({ status: 200, body });
function freshness(feed: FeedFreshness, now: number) {
  const t = Date.parse(feed?.fetched_at ?? "");
  if (!Number.isFinite(t)) return {state:"unknown"};
  const age = (now - t) / 60000;
  return {fetched_at:feed.fetched_at, age_minutes:Math.round(age), state:age<0?"future_timestamp":age>60?"stale":"recent_fetch_unconfirmed"};
}
function eventSummary(e: Event, now: number) {
  return {league:e.league,event_id:e.event_id,game_date:e.game_date,teams:e.teams,
    coverage:e.coverage,lineup_freshness:freshness(e.lineup_freshness,now),
    injury_freshness:freshness(e.injury_freshness,now),listed_players:e.players.length,
    scope:"saved provider roster; not verified complete or live schedule"};
}
function rosterPlayer(p: Player) {
  return {provider_player_id:p.provider_player_id, historical_player_id:p.historical_player_id,
    provider_name:p.provider_name, team:p.team,position:p.position,
    source_role:p.source_role,source_lineup_status:p.source_lineup_status,
    research_state:p.research_state,history_rows:p.history_rows,
    max_metric_observations:p.max_metric_observations,
    injury_reports:p.injury_reports,injury_interpretation:p.injury_interpretation};
}
export async function loadProjection(): Promise<Projection> {
  const path=process.env.SPORTS_RESEARCH_PROJECTION;
  if (!path) throw new Error("projection unavailable");
  const file=await stat(path);
  if (!file.isFile() || file.size>32*1024*1024) throw new Error("invalid projection");
  const raw=await readFile(path,"utf8");
  if (Buffer.byteLength(raw)>32*1024*1024) throw new Error("invalid projection");
  const p=JSON.parse(raw) as Projection;
  if (p.version!==1 || !p.leagues || !Array.isArray(p.events) || p.events.length>200 || !Number.isFinite(Date.parse(p.generated_at))) throw new Error("invalid projection");
  for (const e of p.events) {
    if (!["NFL","NBA"].includes(e.league) || !eventId.test(e.event_id) || !date.test(e.game_date) || !Array.isArray(e.teams) || e.teams.length!==2 || !Array.isArray(e.players) || e.players.length>200) throw new Error("invalid event");
  }
  return p;
}
export function respond(p: Projection, parts: string[], params: URLSearchParams, now=Date.now()): Result {
  const generatedAge=(now-Date.parse(p.generated_at))/60000;
  const meta={generated_at:p.generated_at, projection_age_minutes:Math.round(generatedAge),
    projection_state:generatedAge<0?"future_timestamp":generatedAge>60?"stale":"recent_export",
    scope:p.scope,predictions_enabled:false,odds_enabled:false};
  if (parts.length===0 || (parts.length===1 && parts[0]==="leagues")) {
    if ([...params.keys()].length) return failure(400,"unsupported query");
    return ok({...meta,leagues:p.leagues});
  }
  if (parts[0]!=="events") return failure(404,"not found");
  if (parts.length===1) {
    if ([...params.keys()].some(k=>!["league","date"].includes(k)) || params.getAll("league").length>1 || params.getAll("date").length>1) return failure(400,"invalid query");
    const league=params.get("league"), day=params.get("date");
    if ((league!==null&&!leagues.has(league)) || (day!==null&&(!date.test(day)||!Number.isFinite(Date.parse(day))||new Date(day).toISOString().slice(0,10)!==day))) return failure(400,"invalid league or date");
    return ok({...meta,events:p.events.filter(e=>(!league||e.league===league)&&(!day||e.game_date===day)).map(e=>eventSummary(e,now))});
  }
  if ([...params.keys()].length || parts.length<3 || !["NFL","NBA"].includes(parts[1]) || !eventId.test(parts[2])) return failure(400,"invalid event query");
  const e=p.events.find(e=>e.league===parts[1]&&e.event_id===parts[2]);
  if (!e) return failure(404,"event unavailable");
  if (parts.length===3) return ok({...meta,event:eventSummary(e,now),players:e.players.map(rosterPlayer)});
  if (parts.length!==5 || parts[3]!=="players" || !playerId.test(parts[4])) return failure(400,"invalid player query");
  const player=e.players.find(x=>x.provider_player_id===parts[4]);
  if (!player) return failure(404,"player not listed");
  return ok({...meta,event:eventSummary(e,now),player:{...rosterPlayer(player),performance:player.performance,workload:player.workload,history_as_of_exclusive:e.history_as_of_exclusive}});
}
