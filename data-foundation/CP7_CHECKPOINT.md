# CP7 — Matchup and player research UI
December 6, 2026. Resumed after local game research. Updated private `/research-preview`: league-specific saved dates, Toronto-time export label, direct roster navigation, roster coverage totals, team/role/evidence filters and clear/reset, alphabetic team-separated cards with last-five descriptive averages, injury report notices, player-detail navigation preserving filters, and signed historical comparison bars with sample counts. All players remain accessible; no prediction scores or rankings. Existing private preview gate retained; no production changes. Source written; isolated build and browser/mobile acceptance pending. Model Lab export receipt was previously absent. Do not expose preview publicly; flag is not authentication.

## CP7A build acceptance
December 6, 2026, 13:09 ET. MCP maintenance operation fe2c46db-2a7b-459e-a197-4b2cf01ac802 completed successfully in 166144 ms; disposable sandbox cleanup confirmed. Compiler stdout was not retained by timed-out client. Visual and runtime acceptance pending.

## CP7B — Captured line comparison
Added LineComparison to both FeaturedMarkets and MarketCards. Each bookmaker/line shows over and under separately, source and capture timestamps, game state, historical counts and explicit sample size. Pairing preserves event/player/stat/line/book/snapshot/game-state identity; conflicting quotes shown as conflicts, not averaged. Manually entered whole/half-point thresholds are ephemeral and explicitly not provider offers. No new provider requests, automated wagering, model changes or production release. Four market-card tests passed under Node 22.16.0 on SHA-256-matched local copies of remote source and tests. Full build and browser acceptance pending.

## CP7B build acceptance
December 6, 2026, 13:15 ET. Operation e78f3cc4-f46f-462f-a4e2-521b5bb74f50 completed in 158167 ms with cleanup confirmed; compiler stdout not retained by timed-out client. Visual/runtime acceptance remains pending.

## CP7C — Player statistical detail
Added interactive last-5/10/15 appearance history in priced player detail, signed bar charts, manually entered whole/half-point threshold counts, dated values, missing-value counts, average/min/max and historical-only labels. Added shared season distribution component (median, standard deviation, sample size, middle 50% range, recent vs prior comparison) on roster and price player detail. No fabricated per-game values for roster reports; priced context retains its bound saved history. Four new history unit tests passed under Node 22.16.0 using SHA-256-matched local copies of the exact remote files. Build and visual acceptance pending. No provider calls, model or production changes.

## CP7C build acceptance
December 6, 2026, 13:20 ET. Operation 6c959c15-db9b-45b6-b7a6-fff68db4e70f completed in 174905 ms; sandbox cleanup confirmed. Full stdout not retained by timed-out caller. Visual acceptance pending.

## CP7D — Browser-local research selection tracker
Manual selection records on roster and priced player detail pages; named groups across matches; exact league/player/event IDs; whole/half-point thresholds; observed statistic editor, above/equal/below/pending and per-group matching/opposite counts. Saved page shows browser records separately from server-side evidence ledger. No automatic settlement, wager placement, forecast, or combined odds. Browser storage is local and can be cleared; manual observations are not verified results or prospective evidence. Four regression tests passed on SHA-256-matched local copies of the exact remote source/tests (Node 22.16.0). Build and browser acceptance pending.

## CP7E — Acceptance gates
- Private preview gate off: all research routes unavailable; no private data in public projections. Preview gate on only in isolated staging.
- Fixture-based desktop 1440x900 and mobile 390x844: nav, sport/date, team/role/search/reset, player details, missing history and unsupported leagues, no horizontal overflow.
- Captured quotes: separate snapshots, missing sides/conflicts, manual threshold, equality and missing observations.
- Player history: L5/L10/L15, negative and zero values, threshold changes, dated details.
- Saved tracker: record manual line, cross-match grouping, refresh persistence, manual zero/equality/outcome clear, remove record. Isolated browser storage; never modify owner's saved records.
- Model Lab: available and absent diagnostic exports; flags false; no public predictions.
- Browser verification needs an approved isolated runtime/preview; no direct browser access to the OptiPlex through current tools. No live deployment.
- Worker queue lacks a registered Sports Picker project; no workers dispatched, no queue/permissions altered. Work split into independent source, regression and browser acceptance packages, completed directly where supported.

## CP7D build acceptance
December 6, 2026, 13:26 ET. Maintenance operation 8ea37f96-7a45-4455-91fa-2e9678842d65 completed in 173211 ms with cleanup confirmed. Full stdout not retained. All four feature packages are build-verified, not yet browser-accepted.

## CP7E — Browser runner staged
Added tests/cp7e-browser.mjs (SHA-256 d317c571a4a14a6b89fc5a268c2a62e90880a8fd1b14e9a482615eefe2cb6ced). Uses Node 22+ built-in WebSocket and installed Chromium to drive actual Next.js dev routes in a temporary frontend-only copy with a synthetic fixture projection, separate browser profile, loopback binding and blocked external page requests. Requires existing project node_modules and Chromium sandbox support. No dependency installs or production restart. Checks disabled preview routes, 1440x900 and 390x844 viewport overflow, roster role filters, player detail, captured bookmaker quotes, historical window and line controls, model lab, unsupported league, manual selection result and persistence/removal, missing diagnostics fallback. Test suite prepared but not yet run; source-level checks only. Owner command: cd ~/Apps/sports-picker && node tests/cp7e-browser.mjs. Receipt: data-foundation/cache/cp7e-browser-status.json. Desktop Commander offline; no approved Sports Picker browser execution profile. No policy/permission changes, Codex usage or live changes. Do not claim CP7E passed until browser receipt and any failures are reviewed.

## CP7E — Fixture browser acceptance passed
Receipt 2026-12-06T22:08:40.289Z UTC (17:08 ET), SHA-256 67f82cda0fd796d00627a57033c61e59973582ceefed6aff2ce5ae7d59650c54. Owner-run Chromium suite passed all six reported groups: Chromium loopback debugging preflight; Private preview disabled: four routes deny fixture access; 1440x900: roster filters, player research, quotes, history, model lab, unsupported league, overflow; 390x844: roster filters, player research, quotes, history, model lab, unsupported league, overflow; Browser-local selection create, zero outcome, reload persistence, remove; Missing model export fallback. Temporary dependencies and separate browser profile; synthetic fixtures only. CP7A–D build acceptance and CP7E fixture-browser acceptance complete. CP8 remains open: real export freshness and private preview access boundaries, full release candidate verification, rollback/release plan and explicit deployment approval. No production changes or GitHub push.
