-- Private research view; keep original LUMA rows through the fixed archive boundary.
BEGIN;
CREATE OR REPLACE VIEW sports_research.nba_games AS
WITH x AS (
 SELECT player_id AS provider_id,
 CASE WHEN count(DISTINCT metrics->>'nba_person_id')=1 THEN min(metrics->>'nba_person_id') END AS mapped_id
 FROM propline_basketball_nba_players_ids.records
 WHERE metrics->>'nba_person_id' ~ '^[0-9]+$' GROUP BY player_id
), g AS (
 SELECT season,game_id,player_id,game_date,team,opponent,metrics FROM nba_luma_2026.player_game
 UNION ALL
 SELECT season,game_id,player_id,game_date,team,opponent,metrics FROM nba_luma_2027.player_game WHERE game_date <= DATE '2026-11-29'
 UNION ALL
 SELECT p.season,p.game_id,coalesce(x.mapped_id,'pl-unmapped-'||p.player_id),p.game_date,p.team,p.opponent,p.metrics
 FROM nba_propline_current.player_game p LEFT JOIN x ON x.provider_id='nba:'||p.player_id
 WHERE p.game_date > DATE '2026-11-29'
)
SELECT 'NBA'::text AS league,g.season,g.game_id,g.game_date,g.player_id,g.team,g.opponent,i.name,
 coalesce(i.identity_status,'unresolved') AS identity_status,
 CASE WHEN (g.metrics->>'min')::numeric>0 THEN 'observed'
 WHEN (g.metrics->>'min')::numeric=0 THEN 'zero_minutes' ELSE 'unknown' END AS participation,
 (g.metrics->>'min')::numeric AS workload,g.metrics
FROM g LEFT JOIN sports_research.nba_identity i USING(player_id);
DO $$ BEGIN
 IF (SELECT count(*) FROM nba_propline_current.player_game) <> (SELECT count(*) FROM sports_research.nba_games WHERE game_id LIKE 'pl-%') THEN RAISE EXCEPTION 'PropLine view row mismatch'; END IF;
 IF EXISTS (SELECT 1 FROM sports_research.nba_games GROUP BY game_id,player_id,team HAVING count(*)>1) THEN RAISE EXCEPTION 'duplicate player game'; END IF;
END $$;
COMMIT;
