# BL4 offline final observation adapter

`results-adapter.mjs` accepts a BL1 simulation run plus retained NBA liveData-shaped box score and play-by-play JSON objects. It performs no I/O. A leg must include `nbaGameId`, `teamTricode`, `startsAt`, and `identityVerified: true`; `playerId` must match the NBA `personId`. It supports only exact full-game integer metrics: points, total rebounds, assists, and made three-pointers (`points`/`pts`, `rebounds`/`reb`, `assists`/`ast`, `threePointersMade`/`fg3m`). Combined markets and ambiguous metric labels are unresolved.

For each unique event/player/metric, the adapter requires one matching box score and play-by-play game ID, official `gameStatus === 3`, matching team identity, a scheduled start within 30 minutes of the run start, one actual first-period start timestamp before `asOf`, exactly one player row on the specified team, `played === "1"`, and a nonnegative integer statistic. It returns `{observations, diagnostics}`; only fully checked rows become engine-compatible observations. Missing, DNP, postponed, nonfinal, ambiguous, mismatched, or malformed evidence stays unresolved. Threshold equality is passed unchanged to the engine; this adapter does not implement bookmaker push/void/settlement rules.

These checks validate consistency in supplied objects, not provenance. Inputs are unauthenticated assertions: the adapter cannot establish that bytes came from the NBA, were not edited, are complete/current, or represent an official correction history. `sourceId` labels the claimed feed and game ID only. No network or provider request is made.

Synthetic offline tests: `node --test bettor-lab/results-adapter.test.mjs`.
