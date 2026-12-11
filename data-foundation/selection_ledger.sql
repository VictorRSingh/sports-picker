BEGIN;
ALTER TABLE sports_evidence.records DROP CONSTRAINT IF EXISTS records_kind_check;
ALTER TABLE sports_evidence.records ADD CONSTRAINT records_kind_check CHECK (kind IN ('matchup_snapshot','manual_quote','outcome_snapshot','research_selection'));
COMMIT;
