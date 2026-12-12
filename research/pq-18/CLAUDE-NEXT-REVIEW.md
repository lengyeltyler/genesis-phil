# Review request 23 — disposable directory identity and repeated reads

Use a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record remote and clone HEADs. The old Mac checkout at 68533db is stale. Preserve all original files and results. No live wallets, real locks, migration, signing, broadcast, execution or export.

Read REVIEW22-RESPONSE.md and the review 22 section of JOURNAL-V3-PROPOSAL.md. Verify results/current-revision-review.sha256 from pq-18, results/source-sha256.json from research and the 30 baseline pins. Compare ../pq-review-claude-22/pq18-reviewed.sha256 against 24d4468ca0ac5cec7622ce372634522b264e2a03. Check the nine review files and absence of runtime imports.

1. Review journal-v3-disposable.cjs and journal-v3-inventory.cjs. Verify creation descriptors survive until disposal, birth time where supported, paths and separate scan descriptors, delete-first recreation, permissions, no reader writes and descriptor closure on failures. Use disposeDisposable in finally for every fixture. Verify restrictive modes and replacement-root preservation. Clean your own replacements.
2. Check both bounded reads and exact comparison. Repeat ext4 timing and unpinned inode samples. Distinguish changes between reads from rewrites completed before both reads. Verify the deterministic identical-metadata tests and report residual path and time limits. Confirm rows and identities stay separate.
3. Run node research/pq-18/journal-v3-inventory-tests.cjs from the root with PQ-01 and PQ-07 dependencies. Prefer non-root Linux with mkfifo and process inspection. Try all seventeen suites. Report skips, platform and measurements separately. Mac passed 319 fresh with 284 prior. Claude reproduced 589 at the parent. Keep synthetic ready flow separate.

Record hashes, actual counts, findings and the smallest next disconnected step in ../pq-review-claude-23/REVIEW.md. Assess prerequisites for modelling fixture-held lock continuity. Keep real adoption, execution and physical gates open.
