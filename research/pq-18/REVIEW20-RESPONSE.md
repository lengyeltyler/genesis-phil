# Claude review 20 response

December 12, 2026 UTC. The active PhilPQ checkout and GitHub matched 41cea9f2e02d7d4759bea1b25bd6d40839ef2278 before editing. All 103 review hashes, 79 checkpoint entries, 41 source hashes and 30 baseline pins matched. All seven review files under ../pq-review-claude-20 are unchanged. Re-running the supplied Python digest calculation reproduced the recorded values, including the UTF-16 ordering distinction. Claude reproduced all 502 previous checks on Linux and reported no correctness or safety bugs. The new model awaits independent review.

## Findings

- R20-1. A separate single-operation model derives the complete inventory from in-memory rows, validates source authority and registration, binds owner bytes and generation, and independently rebuilds the digest at decision. Each hold permits one session. A released token cannot decide or release its replacement. Confirmation covers the entire review bundle. There is no observation callback in the new model. Object identity only models exclusion within one module instance. Cached fixtures, clones and change-and-restore remain outside the guarantee.
- R20-2. ReviewBundle.v1 validates a bounded plain JSON scope before invoking the original v3 code. Existing v3 schemas, fingerprinting and encryption remain byte-identical. The original callback API remains a separate earlier experiment.
- R20-3. Stale responses contain a reason and no label. Valid inventory drift identifies the first changed file. Invalid initial evidence refuses opening. A snapshot other than current forces preservation even on an unchanged bundle. No cleanup follows from any result.
- R20-4. Reasons identify observed failures only. An earlier refusal can mask a second failure. This also applies to the older recheck API.
- R20-5. No unlock or KDF optimization. The existing valid stage evidence path costs three to five derivations per observation. Snapshot classification can add up to two per observation. Measure the combined cost independently before adoption.

See JOURNAL-V3-PROPOSAL.md for the exact 13-entry inventory, model assumptions, hold and confirmation rules. Metadata and owners are synthetic fixtures. No real source was registered or locked.

## Test accounting

Fresh macOS arm64 Node v22.14.0 passes total 259. Bundle 41, stage 90, record codec 36, bytes 26 and observation/model 66 passed. The bundle fixture uses a collector over a synthetic provider with disposable encrypted records and simulated owners, paths and generations. The 41 new cases include injected read errors, identity and artifact refusals, independent digest calculation, inventory order, exclusion, replacement, confirmation reuse, stale reasons, strict JSON and restoration limits.

The remaining eleven suites contribute 284 prior checks. Local /bin/ps remains restricted. Recorded total 543 across sixteen suites. The 14 ready-flow checks use stand-ins and a fabricated clear pool. Real acquisition cannot issue a ready plan.

Open gates include actual lock continuity and liveness, complete source and directory verification, version refusal and single recovery routing, interruption and quota handling, export sizing, shared v2 AAD, rollback, malicious password holders, provider and pending evidence, inner signatures, execution lease, separate custody, reboot and physical power loss. No filesystem integration, migration, signing, broadcast, execution or F02-06 closure.
