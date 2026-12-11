# Prospective research evaluation — proposed acceptance protocol
## Scope and safeguards
This is a readiness protocol, not an active experiment or approval to publish forecasts. Historical conditional performance scores do not establish market accuracy. No automatic recommendations, confidence scores, wagers or market rankings. Existing UI remains descriptive.
## Required evidence before evaluation
- Freeze the exact task, eligible player/event cohort, source versions, inclusion/exclusion criteria, baseline, calibration method and evaluation window before the first independently verified event start.
- Retain timestamped original source evidence and captured quote identity, not postgame substitutions. Record missing feeds, unknown participation, stale prices, source conflicts and late entries. Independently verify actual start and final game identity/status; distinguish provider clocks from verified start.
- Preserve original pre-event records; reference observed game-log rows separately. Source revisions must be traceable. No missing statistic interpreted as zero, no equality treated as bookmaker settlement, no unverified final treated as a settled wager.
- Keep retrospective experiments and prospective results separate. Evaluate the entire frozen eligible cohort, including unresolved observations. Report denominators and missingness; avoid selecting a cohort after observing outcomes. Use chronological separation, account for repeated players/events and retain an independent future holdout. Compare against a prespecified descriptive baseline with uncertainty and calibration checks.
## Gates
Current audit is diagnostic only: 60-minute recent-fetch indicator is not proof of live quote availability or prospective eligibility. The exact task, data cadence, independent schedule/final source, sample-size requirement and acceptance thresholds must be established before starting a prospective experiment. Do not enable production predictions based on this document or retrospective scores.

## Shadow capture implementation (December 1, 2026)
`python3 prospective_capture.py` previews capture counts; `--record` writes a private content-addressed snapshot. The fixed baseline and candidate, original qualifying quotes, projection hashes, source catalog and exclusions are preserved. Provider-clock filtering and 60-minute fetch age do not independently verify start or quote availability. Half-point markets only; conditional on observed participation. No scheduled capture or production prediction exposure. Independent event/outcome verification, frozen cohort enrollment and scoring remain pending. Files are integrity-checkable, not tamper-proof against the host owner.

## Shadow scoring
`prospective_score.py OBSERVATIONS SNAPSHOT...` verifies snapshot digests and scores the earliest captured market against supplied final observations. Reports Brier, log loss, calibration bins, unresolved counts and distinct events by task. Supplied start/final/source assertions are not independently authenticated; all results remain validation-ineligible. No live source adapter or scheduler activated.

## Coordinated local capture
Use prospective_runner.py for a no-write readiness preview, or --record for locked private capture with integrity verification and status. Empty cohorts are not archived. No provider polling or public writes. Source acquisition remains a separate quota-guarded step.

## Consolidated pipeline (December 1, 2026)
- `prospective_pipeline.py --refresh-odds --record` performs one explicitly invoked quota-guarded NBA/NFL odds acquisition, rebuilds the private projection and freezes exact identity-bound eligible markets. No public writes or unattended polling enabled. Existing cron unchanged.
- `prospective_nba.py SNAPSHOT BOXSCORE PLAYBYPLAY` adapts retained NBA liveData responses using matched team labels, scheduled time tolerance, exact player ID/team, final status and first-period start action. Rejects incomplete or mismatched records. Input origin is not independently authenticated by this offline adapter; no automatic official endpoint acquisition, NFL adapter or validated live outcome yet.
- `prospective_calibration.py SCORING_REPORT --cutoff ISO_TIMESTAMP` uses outcomes observed before a prespecified cutoff for fit, predictions captured after cutoff for holdout; requires at least 100 observations in each partition per task. This is a diagnostic engineering threshold, not a statistical acceptance criterion. Rejects duplicate markets and cross-partition event leakage. No public recommendations, no permission escalation.
