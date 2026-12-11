-- Private append-only by application convention; database owner can administer.
BEGIN;
CREATE SCHEMA IF NOT EXISTS sports_evidence;
REVOKE ALL ON SCHEMA sports_evidence FROM PUBLIC;
CREATE TABLE IF NOT EXISTS sports_evidence.records (
    record_id text PRIMARY KEY CHECK (record_id ~ '^[0-9a-f]{64}$'),
    kind text NOT NULL CHECK (kind IN ('matchup_snapshot','manual_quote','outcome_snapshot','research_selection')),
    recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    payload text NOT NULL CHECK (jsonb_typeof(payload::jsonb)='object'),
    CHECK (payload::jsonb->>'kind' IS NOT DISTINCT FROM kind)
);
REVOKE ALL ON TABLE sports_evidence.records FROM PUBLIC;
CREATE INDEX IF NOT EXISTS evidence_kind_recorded ON sports_evidence.records(kind,recorded_at);
COMMIT;
