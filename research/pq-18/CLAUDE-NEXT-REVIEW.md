# Review request 26 — disposable review lifecycle and testnet exit criteria

Use a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record remote and clone HEADs. The Mac checkout at 68533db is stale. Preserve original files and results. Use only test-owned temporary fixtures. No live wallets, provider access, signing, transaction execution, export, migration or deployment.

Read REVIEW25-RESPONSE.md, the review 25 section of JOURNAL-V3-PROPOSAL.md and ../TESTNET-MVP.md. Verify results/current-revision-review.sha256 from pq-18, results/source-sha256.json from research and the 30 baseline pins. Compare ../pq-review-claude-25/pq18-reviewed.sha256 against d7fe9cac58c430418dec39c7df7597155ff34f33. Check preservation of all ten review files and absence of runtime imports.

Review the whole checkpoint together.

1. Verify timestamp pinning with delayed and same-tick restores, a timestamp-only change, wrapper exit and restrictive creation masks. Distinguish the harness sibling from in-tree owner records. Check both successful and failed cleanup with descriptor counts, target swaps, private retirement paths, inode preservation and injected unlink failure. Account for every leftover in an isolated parent. Never sweep shared temporary paths.
2. Review journal-v3-fixture-review.cjs, journal-v3-disposable.cjs, journal-v3-bundle.cjs and tests. Exercise verifier failure before and after capture, before confirmation, after decision and at explicit release. Check failed acquisition, wrong handles, disposal while reserved, identical-byte reacquisition, child exit, epoch changes, direct evidence drift and restoration. Compare unguarded behavior. Check separation from confirmations and no authority to act.
3. Run node research/pq-18/journal-v3-inventory-tests.cjs and node research/pq-18/journal-v3-bundle-tests.cjs from the repository root with PQ-01 and PQ-07 dependencies. Try all seventeen suites on non-root Linux with mkfifo and process inspection. Codex passed 375 fresh on Mac with 284 prior. Claude reproduced 630 at the parent. Report actual reruns, skips, platform data, simulated metadata and synthetic ready flow separately.
4. Assess whether any reproducible preservation or isolation defect blocks freezing fixture work. Review the MVP exit criteria against repository evidence. Prioritize a combined read-only local-node observation and pending-evidence packet. Identify unsupported assumptions, including what a node cannot establish. Avoid treating suite counts as product readiness.

Record hashes, findings, counts and a bounded milestone recommendation in ../pq-review-claude-26/REVIEW.md. Keep adoption, execution and physical gates open.
