-- Apply ONLY to a new dedicated candidate database as migration owner.
BEGIN;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
CREATE SCHEMA owner_auth;
REVOKE ALL ON SCHEMA owner_auth FROM PUBLIC;
CREATE TABLE owner_auth.principals (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 provider text NOT NULL CHECK(provider='discord'),
 subject text NOT NULL CHECK(subject ~ '^[1-9][0-9]{16,19}$'),
 role text NOT NULL CHECK(role IN ('owner','viewer')),
 active boolean NOT NULL DEFAULT false,
 UNIQUE(provider,subject)
);
CREATE TABLE owner_auth.flows (
 state_hash text PRIMARY KEY CHECK(state_hash ~ '^[a-f0-9]{64}$'),
 binding_hash text NOT NULL CHECK(binding_hash ~ '^[a-f0-9]{64}$'),
 verifier text NOT NULL CHECK(verifier ~ '^[A-Za-z0-9_-]{43}$'),
 target text NOT NULL CHECK(target IN ('daily','history','shadow')),
 expires_at timestamptz NOT NULL
);
CREATE TABLE owner_auth.sessions (
 token_hash text PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 principal_id bigint NOT NULL REFERENCES owner_auth.principals(id),
 issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 last_seen timestamptz NOT NULL DEFAULT clock_timestamp(),
 revoked_at timestamptz
);
CREATE INDEX sessions_principal ON owner_auth.sessions(principal_id);
CREATE INDEX sessions_expiry ON owner_auth.sessions(expires_at);
CREATE INDEX flows_expiry ON owner_auth.flows(expires_at);
CREATE TABLE owner_auth.limits (
 bucket text NOT NULL CHECK(bucket ~ '^(global|source:[a-f0-9]{64})$'),
 window_start bigint NOT NULL,
 count integer NOT NULL CHECK(count BETWEEN 1 AND 1000000),
 PRIMARY KEY(bucket,window_start)
);
CREATE TABLE owner_auth.events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 happened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 category text NOT NULL CHECK(category IN ('login-ok','login-denied','flow-rejected','logout','rate-limited')),
 principal_id bigint REFERENCES owner_auth.principals(id)
);
GRANT USAGE ON SCHEMA owner_auth TO sp_auth_app;
GRANT SELECT ON owner_auth.principals TO sp_auth_app;
GRANT SELECT,INSERT,DELETE ON owner_auth.flows TO sp_auth_app;
GRANT SELECT,INSERT,UPDATE ON owner_auth.sessions TO sp_auth_app;
GRANT SELECT,INSERT,UPDATE ON owner_auth.limits TO sp_auth_app;
GRANT INSERT ON owner_auth.events TO sp_auth_app;
GRANT USAGE ON SEQUENCE owner_auth.events_id_seq TO sp_auth_app;
COMMIT;
