# PQ-18 disconnected assembler — Codex results

December 10, 2026 (America/Chicago). Independent review pending.

## Implemented

Added `plan-assembler.cjs`, taking only an operation ID for selection. It derives the request, original journal, signing slots, configuration, context and action from internally acquired evidence. It scans source records before and after read-only chain collection and refuses changes. Consumption repeats acquisition and decision, compares both context and action, and accepts only a plan issued by the current assembler instance. Outputs remain `executable:false`; consumption records only `consumed_without_execution`.

Extended `coordinator-evidence.cjs` with an optional authenticated operation selection. Added disposable fixtures and two distinct test suites. The prior F2 retained-attempt implementation is unchanged. No wallet signing, broadcasting or unlock entry point imports the assembler.

## Fresh validation

| Suite | Passed | Evidence class |
|---|---:|---|
| Assembler acquisition | 24 | Actual modules, encrypted disposable source fixtures, synthetic MPT provider |
| Assembler flow | 14 | Private test-only dependency stand-ins; fabricated clear pending state |
| Offline evidence | 33 | Existing regression suite rerun |
| Observation/model | 60 | Existing regression suite rerun |

**131 checks run and passed in this change.** The earlier 47 plan-store and 27 process-crash checks remain recorded but were not rerun: those implementation files did not change. Combined recorded counts are 205, not 205 fresh checks.

The flow suite tests re-derivation at consumption, changed action with otherwise identical context, changed source/journal/signer/head inputs, expiry, rejection of externally created plans and old assembler instances, one-use consumption, and preservation of earlier attempts on replacement. The actual acquisition suite proves that unknown pending state creates no ready plan and that caller-asserted fields are rejected.

## Limits and next review

The real collector always reports `pendingRelay:unknown`; no real retry-ready or successful consume path is enabled. F1's derivation/recheck boundary is implemented, but F1 is not closed as a connection-readiness finding. F2 is addressed only within disconnected persistence, pending independent review. No generic-store record is a transaction permission.

Provider canonicality remains trusted; embedded SLH-DSA signatures are not independently verified by the journal reader. Slots requiring slot 1 and lost prior-inclusion evidence are refused. Account-wide dependency policy, exclusive signer custody assumptions, physical power loss, real reboot, F3–F5 and F02-06 remain unresolved. No unlock optimization, execution bridge, signing or broadcasting was added.

Next: Claude review of F1 and F2 together, including the explicit distinction between actual acquisition tests and stand-in flow tests.
