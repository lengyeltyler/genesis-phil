# Review request 25 — sibling locks in disposable fixtures

Use a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record remote and clone HEADs. The Mac checkout at 68533db is stale. Preserve all originals. Use only new throwaway fixtures. No live paths, runtime locks, recovery, migration, signing, broadcast, execution or export.

Read REVIEW24-RESPONSE.md and the review 24 section of JOURNAL-V3-PROPOSAL.md. Verify results/current-revision-review.sha256 from pq-18, results/source-sha256.json from research and the 30 baseline pins. Compare ../pq-review-claude-24/pq18-reviewed.sha256 against 27895922b4d09d7b2b9fcbf6ee1751b33d9c0b54. Verify all nine preserved files and absence of runtime imports.

1. Review journal-v3-disposable.cjs, journal-v3-inventory.cjs and journal-v3-inventory-tests.cjs. Check exclusive creation, placement, mode, exact nonce bytes, held descriptor identity, link count, writeEpoch and checks before enumeration and after scan descriptor closure. Confirm separation from rows, identities, bundle generation and confirmations.
2. Independently check deletion, replacement, reacquisition, second-process contention, exited holders, cleanup failures, descriptor closure and preservation of foreign locks. Distinguish observed loss from changes restored between samples. Check direct, deferred and wrong-handle writes. Record residual path and release races. Dispose in finally and account for every test-created sibling and tree. Only remove leftovers independently verified as your own.
3. Run node research/pq-18/journal-v3-inventory-tests.cjs from the root with PQ-01 and PQ-07 dependencies. Prefer non-root Linux with mkfifo and process inspection. Try all seventeen suites. Separate skips, simulated metadata and synthetic ready flow. Codex passed 346 fresh Mac checks with 284 prior. Claude reproduced 614 at the parent.

Record hashes, counts, findings and the smallest next disconnected step in ../pq-review-claude-25/REVIEW.md. Assess prerequisites for fixture-only checks through decision and release. Keep all adoption, execution and physical gates open.
