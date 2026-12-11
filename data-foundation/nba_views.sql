BEGIN;
CREATE SCHEMA IF NOT EXISTS nba_observed;
REVOKE ALL ON SCHEMA nba_observed FROM PUBLIC;
CREATE OR REPLACE VIEW nba_observed.current_player_games AS
SELECT g.*,p.name FROM nba_luma_2027.player_game g
LEFT JOIN nba_luma_identities.players p USING(player_id);
CREATE OR REPLACE VIEW nba_observed.current_team_box_aggregates AS
SELECT season,game_id,game_date,team,opponent,home,result,count(*) AS player_rows,
CASE WHEN count(metrics->>'pts')=count(*) THEN sum((metrics->>'pts')::numeric) END AS player_points,
CASE WHEN count(metrics->>'fgm')=count(*) THEN sum((metrics->>'fgm')::numeric) END AS player_fgm,
CASE WHEN count(metrics->>'fga')=count(*) THEN sum((metrics->>'fga')::numeric) END AS player_fga,
CASE WHEN count(metrics->>'ast')=count(*) THEN sum((metrics->>'ast')::numeric) END AS player_assists,
CASE WHEN count(metrics->>'reb')=count(*) THEN sum((metrics->>'reb')::numeric) END AS player_rebounds,
CASE WHEN count(metrics->>'tov')=count(*) THEN sum((metrics->>'tov')::numeric) END AS player_turnovers
FROM nba_luma_2027.player_game
GROUP BY season,game_id,game_date,team,opponent,home,result;
COMMIT;
