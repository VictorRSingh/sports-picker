# P3 isolated production authentication candidate

Status: implemented core, not integrated into either website, not deployed, no real credentials enrolled. Only synthetic identities used in the test harness. Baseline ee1294c.

Run locally as normal OptiPlex user:
```bash
cd ~/Apps/sports-picker
docker image inspect postgres:17 --format '{{.Id}}'
bash -n release/unified-production/auth/run-mock-tests.sh
bash release/unified-production/auth/run-mock-tests.sh
```
If the official postgres:17 image is absent, obtain it explicitly with docker pull postgres:17; no auto-pull or retry. The existing node:22-slim image is also required. The test script creates a fresh internal Docker network, a fresh temporary PostgreSQL database and credentials, and a bounded test runner. No published ports or connection to any existing database. Cleanup removes only containers/network IDs created by this invocation and temporary storage. Dependency installation and audit use the public registry in a separate disposable container without credentials. No host credentials or research data are mounted. Network egress in that dependency stage is not firewall restricted.

Components:
- schema.sql: distinct owner schema, restricted application role, explicit Discord principal enrollment, flow/session/rate-limit/audit tables.
- store.mjs: atomic flow consumption, hashed session token, 8-hour absolute / 30-minute idle deadline, per-request owner role and active status checks, session rotation/revocation, database-persistent 15-minute fixed-window counters. A denied source can consume global budget; global limit protects the owner-only app, but needs abuse/recovery review.
- service.mjs: request contract (not an HTTP server), fixed HTTPS origin for POST, redirect enum, secure host-only cookie, mockable provider, one-use browser-bound PKCE flows. Errors thrown by DB must be mapped to 503 without revealing data by future HTTP wrapper. Exact trusted-source digest must originate from verified proxy, never client header. HTTP callback needs exact host/method, bounded query, duplicate-cookie rejection, no-store headers, CSRF token/fetch-metadata policy, sanitized logging, browser tests.
- discord.mjs: candidate OAuth adapter using oauth4webapi 3.8.8 and pg 8.23.1. Authorization code + S256, state and issuer validation, identify scope, fixed official endpoints, immutable subject. No real OAuth request made. Tokens kept only in transient memory; provider revocation/lifetime policy still needs review. Library/API compatibility, dependency integrity and advisory review must be confirmed before any real credentials.
- test.mjs: offline mock identities, authorization URL and wrong-issuer check for real adapter, database integration tests, no enrollment privilege, flow binding/replay, concurrent consume, expiration, rotation, logout and rate limits. Operator disable/revocation test follows. Test runner not a deployable server.

Important remaining gaps: no owner enrollment UI, no production DB migration, no production OAuth app, no Next.js HTTP route or DAL integration, no TLS proxy, no real provider callback, no independent review. Do not point this at sports data DB. Only operator may disable identity; disable and revoke all sessions transactionally, never re-enable before revocation. Production needs periodic operator-only cleanup of expired flows/sessions/limit windows and bounded audit retention, backup/restore, consistent transaction locking/revocation tests including concurrent disable/reactivation, hashed source identifiers with managed key, session cleanup and audit review. Actual package lock generated in scratch; lock hash printed for evidence, reviewed immutable lock must be retained in subsequent implementation. All production readiness gates remain pending. No production authorization.
