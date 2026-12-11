# Sports Picker SP.1 — historical data pilot

Isolated Python 3 standard-library ingestion prototype; production Next.js and Docker services are unchanged. SQLite is a staging proof of concept, not the final PostgreSQL architecture. Run from data-foundation:

    python3 ingest.py --fetch
    python3 -m unittest discover -s tests -v

Local cache is ignored by Git. Imports replace the pilot snapshot atomically, record source URL/hash/size/import time, enforce primary and foreign keys, preserve missing vs zero and signed yardage, and quarantine rows with missing identity or unmatched game/team. Raw data stays in cache. The NFL player feed has 150 source columns; this pilot retains 11 offensive metrics, and MLB retains 11 batting and 9 pitching metrics. The NFL category label is a metrics category, not a verified participation or offensive-role filter. MLB players have provider IDs but no resolved names. No player appearance/eligibility inference or predictions. Historical source corrections can overwrite previous snapshot, so build a versioned as-of archive before forecasting/backtesting.

## Source review
- nflverse player stats: https://nflreadr.nflverse.com/reference/load_player_stats ; majority of data CC BY 4.0 per https://nflreadpy.nflverse.com/ . Attribute nflverse and retain dataset-specific terms. Schedule CSV from https://github.com/nflverse/nfldata ; imported dates/results only, not odds columns. Confirm schedule-specific rights before production distribution.
- Retrosheet: https://www.retrosheet.org/downloads/csvdownloads.html ; https://www.retrosheet.org/downloads/csvoverview.html . The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at www.retrosheet.org. Preserve attribution on derived displays and exports.
- NBA: https://api-hub.nba.com/termsofuse explicitly restricts gambling-related use and comprehensive regularly updated databases. NBA-derived mirrors do not automatically remove these restrictions. Disabled in new ingestion.
- NHL: https://www.nhl.com/info/terms-of-service restricts unauthorized automated harvesting. No new ingestion pending permission or appropriately licensed alternative.
- MLB Stats API: current-season update rights unverified. Not imported.
- The Odds API: https://the-odds-api.com/liveapi/guides/v4/ ; free plan limited; prop endpoint is event-based. Confirm quota, permitted storage and actual sportsbook coverage before activation. PROLINE coverage unknown. No odds imported. No accounts/keys created.
- Existing FOX/Covers production routes left unchanged; audit terms before expanding or migrating those sources.

## Verified results 2026-11-30
NFL 2025: 285 games completed, 19,400 accepted player-stat rows.
NFL 2026: 272 schedule records, 178 completed games with stats, 12,361 accepted player-stat rows.
NFL total: 557 games, 2,420 unique identified players, 31,761 rows, 34 missing-ID rows quarantined.
MLB 2025: 2,478 games, 1,471 provider player IDs, 73,092 batting and 21,368 pitching rows. Includes all-star/postseason games, so filter phase for research.
Totals: 126,221 stat records; SQLite 36,999,168 bytes; raw files + DB approx 61 MiB. Two successful imports with identical counts, integrity_check ok, four unit tests passed. No persistent worker or production integration deployed. Historical coverage for NBA/NHL and licensed current odds remain unresolved.

## Next package
PostgreSQL normalized schema, source identities and aliases, ingestion-run ledger, timestamped source versions, league-specific data quality/participation, multi-season NFL/MLB backfill, eligible provider review for NBA/NHL and current props. Then scheduled refreshes and app read paths; mobile-first game flow, evidence-based analysis and research comparison workspace. No automatic wagering. No real probability estimates until validated models and as-of backtests.

## NHL analytics pilot — 2026-11-30
MoneyPuck publishes downloadable data for non-commercial use with clear attribution (https://moneypuck.com/data.htm). Downloaded its explicitly linked all-team game-by-game CSV (https://moneypuck.com/moneypuck/playerData/careers/gameByGame/all_teams.csv), 128,827,261 bytes, SHA256 51efe1750bd5995363dae475652284d91c1e24cce2723454cb0b18ba1011528f. Run python3 nhl_analytics.py from data-foundation to import the cached CSV. Separate local analytics-only SQLite database, no production connection or wagering-related use; 47,187 valid all-situation team-game rows across 23,651 distinct games, 2008-10-04 to 2026-11-29, 115 invalid identity rows quarantined, integrity check ok. Some games have an incomplete team pair; do not treat distinct game count as verified complete games. No player-level data imported yet. Credit MoneyPuck.com wherever displayed. NBA candidate BALLDONTLIE permits analytics, but free tier excludes player game stats (https://docs.balldontlie.io/ and https://www.balldontlie.io/terms.html); account/key not created. Eoin Moore archive derives from NBA.com per its project README; open license alone does not resolve upstream permissions. NBA automated historical ingestion still pending suitable source. Existing production routes unchanged.
