# Review request 24 — cooperative writes during disposable scans

Use a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record remote and clone HEADs. The older Mac checkout at 68533db is stale. Preserve original sources, results and probes. Use only throwaway fixtures. No live wallets, real locks, recovery actions, migration, signing, broadcast, execution or export.

Read REVIEW23-RESPONSE.md and the review 23 section of JOURNAL-V3-PROPOSAL.md. Verify results/current-revision-review.sha256 from pq-18, results/source-sha256.json from research and the 30 baseline pins. Compare ../pq-review-claude-23/pq18-reviewed.sha256 against 2cfa88fa5859f651dc2259cac2ab4ea86bab5b2a. Check all eight preserved review files. Use v2 for section E only. Verify absence of runtime imports.

1. Review journal-v3-disposable.cjs, journal-v3-inventory.cjs and journal-v3-inventory-tests.cjs. Check per-handle generations from before enumeration through descriptor closure, failed and identical writes, nested calls, distinct handles and disposal. Verify clean results still contain only rows and identities and the counter stays outside confirmations.
2. Repeat the timing trials with direct and wrapped writes, checking injection positions with independent filesystem calls. Distinguish real ext4 observations from deterministic equal-metadata tests. Check missing-root errors, revocation, descriptor cleanup and all three special bits. Report actual versus simulated mode coverage.
3. Run node research/pq-18/journal-v3-inventory-tests.cjs from the root with PQ-01 and PQ-07 dependencies. Prefer non-root Linux with mkfifo and process inspection. Try all seventeen suites. Report skips and platform measurements separately. Codex passed 330 fresh Mac checks with 284 prior. Claude reproduced 603 at the parent. Keep synthetic ready flow separate.

Record hashes, actual counts, findings and the smallest next disconnected step in ../pq-review-claude-24/REVIEW.md. Assess fixture-only lock options and how to detect lost or reacquired holds. Keep adoption, execution and physical gates open.
