# Review request 22 — disposable inventory and hold nonces

Use a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record both HEADs. The older Mac checkout at 68533db is stale. Keep originals and results untouched. Use only throwaway fixtures. No live paths, credentials, real locks, recovery, signing, broadcast, migration or export.

Read REVIEW21-RESPONSE.md and the reader contract in JOURNAL-V3-PROPOSAL.md. Verify results/current-revision-review.sha256 from pq-18, results/source-sha256.json from research and the 30 baseline pins. Compare ../pq-review-claude-21/pq18-reviewed.sha256 against parent b7de40983be568db2b9fb6ddedfbd7e48a947ff0. Check preservation of all nine review files and absence of runtime imports.

1. Independently reproduce ReviewBundle.v2 digest including nonce. Check distinct confirmations across cloned sources and fresh modules, generation reuse, release on capture failure and Buffer length overrides. Distinguish confirmation separation from actual exclusion.
2. Review journal-v3-disposable.cjs, journal-v3-layout.cjs, journal-v3-inventory.cjs and fixtures. Check the issued-handle boundary, pinned directories, exact enumeration, ownership, size limits, ENOENT, nonblocking no-follow opens, exact reads, EOF, inode swaps and cleanup. Compare trees independently on success and refusal. Document residual path races and distinguish adapter reads from harness writes. Verify device/inode output stays separate and only the test feeds rows to the model.
3. From the repository root with PQ-01 and PQ-07 dependencies, run node research/pq-18/journal-v3-inventory-tests.cjs and node research/pq-18/journal-v3-bundle-tests.cjs. Prefer non-root Linux with mkfifo and process inspection. Report skips separately, especially chmod 000 under root. Try all seventeen suites. Codex passed 305 fresh on Mac with 284 prior. Claude reproduced 543 at the parent. Keep synthetic ready flow separate.

Record hashes, actual counts, platform differences, findings and the smallest next disconnected step in ../pq-review-claude-22/REVIEW.md. Keep adoption, execution and physical gates open.
