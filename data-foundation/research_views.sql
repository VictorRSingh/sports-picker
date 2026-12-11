-- SP.5A: private observed data, not predictions. No public grants.
BEGIN;
CREATE SCHEMA IF NOT EXISTS sports_research;
REVOKE ALL ON SCHEMA sports_research FROM PUBLIC;
CREATE OR REPLACE VIEW sports_research.nba_identity AS
WITH x AS (
 SELECT metrics->>'nba_person_id' AS player_id,
 CASE WHEN count(DISTINCT name)=1 THEN min(name) END AS name,
 count(DISTINCT name) AS names
 FROM propline_basketball_nba_players_ids.records
 WHERE metrics->>'nba_person_id' IS NOT NULL GROUP BY 1
)
SELECT coalesce(p.player_id,x.player_id) AS player_id,
 CASE WHEN x.names>1 OR (p.name IS NOT NULL AND x.name IS NOT NULL AND lower(p.name)<>lower(x.name)) THEN NULL ELSE coalesce(x.name,p.name) END AS name,
 p.name AS luma_name,x.name AS propline_name,
 CASE WHEN x.names>1 OR (p.name IS NOT NULL AND x.name IS NOT NULL AND lower(p.name)<>lower(x.name)) THEN 'name_conflict'
 WHEN p.name IS NOT NULL AND x.name IS NOT NULL THEN 'both'
 WHEN p.name IS NOT NULL THEN 'luma_only' ELSE 'propline_only' END AS identity_status
FROM nba_luma_identities.players p FULL JOIN x USING(player_id);
CREATE OR REPLACE VIEW sports_research.nba_games AS
WITH g AS (SELECT * FROM nba_luma_2026.player_game UNION ALL SELECT * FROM nba_luma_2027.player_game)
SELECT 'NBA'::text AS league,g.season,g.game_id,g.game_date,g.player_id,g.team,g.opponent,i.name,
 coalesce(i.identity_status,'unresolved') AS identity_status,
 CASE WHEN (g.metrics->>'min')::numeric>0 THEN 'observed'
 WHEN (g.metrics->>'min')::numeric=0 THEN 'zero_minutes' ELSE 'unknown' END AS participation,
 (g.metrics->>'min')::numeric AS workload,g.metrics
FROM g LEFT JOIN sports_research.nba_identity i USING(player_id);
CREATE OR REPLACE VIEW sports_research.nfl_games AS
WITH n AS (
 SELECT game_id,gsis_id,team,
 CASE WHEN count(*)=1 THEN max(offense_snaps) END AS offense_snaps
 FROM nfl_participation.snap_game WHERE gsis_id IS NOT NULL GROUP BY 1,2,3
)
SELECT 'NFL'::text AS league,g.season,g.game_id,g.game_date,s.player_id,s.team,s.opponent,p.name,
 CASE WHEN p.name IS NULL THEN 'unresolved' ELSE 'source_id' END AS identity_status,
 CASE WHEN n.offense_snaps>0 THEN 'observed' WHEN n.offense_snaps=0 THEN 'zero_offense_snaps' ELSE 'unknown' END AS participation,
 n.offense_snaps::numeric AS workload,s.metrics
FROM sports_core.player_stats s JOIN sports_core.games g USING(league,game_id)
LEFT JOIN sports_core.players p USING(league,player_id)
LEFT JOIN n ON n.game_id=s.game_id AND n.gsis_id=s.player_id AND n.team=s.team
WHERE s.league='NFL' AND s.category='offense' AND g.home_score IS NOT NULL AND g.away_score IS NOT NULL;
COMMIT;
