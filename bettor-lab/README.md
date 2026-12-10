# Bettor Lab — offline research experiment
BL1 strategy engine and local archive prototype. Simulation only, no sportsbook connection, money movement, public prediction, or production deployment.
Eight fixed profiles (conservative, balanced, high-risk, value, role-player, matchup, contrarian, control). Risk labels refer to simulated leg count, not safety. All stakes are one virtual unit; starting reporting equity is 100. Heuristic research scores are NOT probabilities. Value abstains without accepted, timestamped calibration evidence. Control uses a reproducible randomized ordering, matching Balanced's two-leg structure. Each ticket uses distinct games; insufficient candidates produce no bet. Combined prices assume multiplication of separate game prices; no sportsbook parlay quote is claimed. High-risk needs four distinct events; conservative uses a single selection. Weights and minimum history are experimental v1 choices.
## Commands (Node 22)
- node --test bettor-lab/engine.test.mjs bettor-lab/cli.test.mjs
- node bettor-lab/cli.mjs capture SNAPSHOT.json
- node bettor-lab/cli.mjs settle YYYY-MM-DD OBSERVATIONS.json
- node bettor-lab/cli.mjs report
Capture takes a shared normalized NBA evidence snapshot, current Toronto date/time, with exact player/event/market/quote IDs, odds timestamps, history cutoff, last-ten and season threshold counts, availability, identity, normalized workload stability and matchup features. See synthetic fixtures in engine.test.mjs for schema. Only nonnegative half-point lines supported, no same-game legs, no missing data imputed. One exclusive-write capture per day; pending settlement may be retried; final report locked. SHA-256 detects unintended file changes, not malicious rewriting by the host owner. Local files excluded from Git.
Settlement takes independently sourced final observations with identity, participation, source and timestamp metadata. The prototype checks supplied assertions but does not authenticate them. Missing/DNP/unverified observations stay unresolved. No real bookmaker settlement rules, pushes or voids are implemented. Reports distinguish leg accuracy, ticket accuracy, unresolved and abstentions; ROI and drawdown are hypothetical, on resolved days only.
## Remaining gates
BL2: connect existing timestamped odds/roster/history evidence, independently verify start and final records, confirm data permissions and quotas; no invented metrics. Add explicit frozen cohort and daily source health.
BL3: strengthen archive with atomic writes/append-only audit and per-day chronological accounting, separate closing-line evidence and strategy revisions.
BL4: connect official final observation adapters, resolve postponements/DNP/push rules explicitly; independent settlement and replay tests.
BL5: private simulation dashboard, separate from current public research routes.
BL6: scheduler for 07:00/07:30 Eastern and completion-based nightly checks; DST, duplicate runs, missed runs, quota and stale-data guards; 7-day engineering pilot then longer preregistered evaluation with calibration, uncertainty, repeated-game dependence and held-out comparisons.
No scheduled jobs or real-money wagering have been activated. No forecast validation is claimed. Existing production deployment is untouched.
