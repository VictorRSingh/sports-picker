BEGIN;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='sports_app_reader') THEN
  CREATE ROLE sports_app_reader NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
 END IF;
END $$;
GRANT sports_app_reader TO sports_owner;
GRANT USAGE ON SCHEMA sports_research,propline_basketball_nba_lineups,propline_football_nfl_lineups,propline_basketball_nba_injuries,propline_football_nfl_injuries,propline_basketball_nba_players_ids TO sports_app_reader;
GRANT SELECT ON sports_research.nba_games,sports_research.nfl_games TO sports_app_reader;
GRANT SELECT ON propline_basketball_nba_lineups.records,propline_basketball_nba_lineups.source,propline_football_nfl_lineups.records,propline_football_nfl_lineups.source,propline_basketball_nba_injuries.records,propline_basketball_nba_injuries.source,propline_football_nfl_injuries.records,propline_football_nfl_injuries.source,propline_basketball_nba_players_ids.records TO sports_app_reader;
COMMIT;
