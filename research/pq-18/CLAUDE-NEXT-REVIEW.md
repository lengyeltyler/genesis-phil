# Review request 19 — exact in-memory evidence rechecks

Start from a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record GitHub and local HEAD. The older Mac checkout at 68533db is stale. Preserve all originals and probes. No live wallet, real credentials, migration, signing service, broadcasting, disk installation or export writer.

Read REVIEW18-RESPONSE.md and the review 18 section of JOURNAL-V3-PROPOSAL.md. Verify results/current-revision-review.sha256 from pq-18 and results/source-sha256.json from research. Compare ../pq-review-claude-18/pq18-reviewed.sha256 against 37a22a8. Verify the 30 baseline modules and absence of runtime imports.

Inspect journal-v3-stage.cjs and journal-v3-stage-tests.cjs. Independently recompute all five digests, including the maximum-size stage. Test each changed field, equal diagnostics with different sealings of an adjacent descendant, a distinct stage carrying the same records, one-byte variants, null versus empty, torn temp, unsupported observations, changed context, failed stage validation, input mutation and frozen outputs. Confirm recheck cannot turn repeated invalid-stage observations into unchanged. Confirm the original matrix, parent-only decode and string-only assessInstall behavior. Assess trust in the supplied review, change-and-restore limits and KDF costs. No result grants cleanup or replay authority.

Run node research/pq-18/journal-v3-stage-tests.cjs from the repository root with PQ-01 and PQ-07 dependencies. Try all fifteen suites with process identity inspection available. Codex ran 203 fresh Mac checks (75 stage, 36 codec, 26 bytes, 66 model). Another 284 are prior. Claude reproduced the earlier 470 only. Keep synthetic ready flow distinct from actual evidence.

Record hashes, actual reruns, findings and the smallest next disconnected step in ../pq-review-claude-19/REVIEW.md. Consider what further evidence a future locked recovery review would require before filesystem adoption. Keep execution and physical validation gates open.
