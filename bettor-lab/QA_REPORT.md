# Bettor Lab independent QA

## Scope

Reviewed `engine.mjs`, `cli.mjs`, and the existing engine/CLI tests. Added offline adversarial coverage in `qa.test.mjs`; no engine or other agent files were changed. All fixtures are synthetic. This is contract QA only: it does not validate forecasts, data quality, or production readiness.

## Findings

### Settlement omits league from result identity

`settle()` keys observations by event ID, player ID, and metric, while each candidate also carries a league. The adversarial QA demonstrates that an observation explicitly labeled `WNBA` can settle an `NBA` candidate as a win if those three fields match. Include league in the settlement key and reject mismatched identities; consider also binding settlement to the frozen quote/market identity where the source supports it. The prototype does not authenticate source assertions, as its README states.

### Checks that passed

- Stale/future quotes, future evidence, unverified identities, unsupported timestamp strings, and invalid history counts are excluded by simulation.
- History later than its evidence timestamp is excluded. Since eligible events must start after `asOf`, the tested future history cutoff is also after evidence time and is rejected.
- Missing/malformed observations remain unresolved; duplicate observation identities and duplicate eligible markets are rejected.
- Duplicate events cannot fill multi-leg tickets; empty samples yield zero counts and null rates/ROI.
- Simulation replays deterministically for identical input. Input digest changes when candidate order changes. Existing CLI coverage verifies digest mismatch detection after a stored payload is altered.

## Commands and results

Command: `node --test bettor-lab/engine.test.mjs bettor-lab/cli.test.mjs bettor-lab/qa.test.mjs`

Result: 14 tests passed, 0 failed. The league omission test currently asserts and reproduces the defect rather than asserting the desired contract, so this green result does not mean settlement identity is fully correct.

The CLI test uses temporary local files and a temporary store. No network requests, credentials, external apps, live servers, scheduling, deployments, pushes, subscriptions, or wagers were used.

## Limitation

Other agents are working on isolated copies; their changes were unavailable for integration validation in this review. Re-run these checks against the integrated tree. No forecast performance or production suitability is established.
