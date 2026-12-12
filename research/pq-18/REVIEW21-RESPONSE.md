# Claude review 21 response

The active checkout and GitHub matched b7de40983be568db2b9fb6ddedfbd7e48a947ff0 before edits. All 107 review hashes, 83 checkpoint entries, 43 source hashes and 30 baseline pins matched. The nine original files in [review 21](../pq-review-claude-21/REVIEW.md) are preserved. Claude reproduced 543 checks across sixteen suites on Linux and reported no correctness or safety bugs at that parent. Independent review of this change is pending.

## Findings

- R21-1. Each simulated hold binds a new 128-bit random nonce into ReviewBundle.v2. Two fresh module instances with equal inputs and generation reject one another's confirmations. Exclusion remains local to one loaded module and one source object. The nonce proves neither lock ownership nor consent.
- R21-2. The model bounds allocation using the intrinsic typed-array byte length and derives size and digest from its own copy. The reader allocates its own Buffers.
- R21-3. Unexpected capture errors during acquisition release the simulated hold and surface as unavailable. Known refusals retain their reasons.
- R21-4. No automatic expiry or lock stealing. Callers must decide or release. An abandoned session can block its source indefinitely.
- R21-5. The first failing check can hide other failures. Adapter refusals expose only unavailable.
- R21-6. No derivation changes. Claude measured 6–14 derivations per complete simulated session at the parent. The reader performs no decryption.

## Disposable inventory

The [reader contract](JOURNAL-V3-PROPOSAL.md#reader-contract) covers the exact read protocol and limits. The harness alone creates, populates, mutates and removes temporary trees. Clean and refused observations left the compared tree snapshots unchanged. The compatibility test supplies one set of rows to the in-memory model. It establishes no freshness beyond observation. No runtime store, scanner, encryption, recovery dispatcher or export path changed.

## Test accounting

Fresh macOS arm64 Node v22.14.0 passes total 305 across six suites. Inventory 43 with zero skips, bundle 44, stage 90, codec 36, exact bytes 26 and observation/model 66. Tests use synthetic metadata, owners and provider evidence. The inventory suite covers actual temporary files and controlled changes during reads. Eleven unchanged suites contribute 284 prior checks because process inspection remains restricted locally. Recorded total 589 across seventeen suites. The 14 ready-flow checks use a fabricated clear pool. Real pending evidence remains unknown and real acquisition cannot issue ready plans.

Linux behavior, atomic directory confinement, real lock continuity, identity binding, version gates, legacy routing, export sizing, interruption handling and rollback remain open. No migration, signing, broadcasting, execution, F02-06 closure or unlock optimization. Provider trust, inner signatures, malicious password holders, separate custody and physical power loss still require independent work.
