# Review request 18 — temporary record consistency

Use a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record local and remote commit IDs. The older Mac checkout at 68533db is stale. Preserve original results, reviews and probes. No real wallet, credentials, migration, signing service, broadcast, disk installation or export writer.

Read REVIEW17-RESPONSE.md and the review 17 section of JOURNAL-V3-PROPOSAL.md. Verify results/current-revision-review.sha256 from pq-18 and results/source-sha256.json from research. Compare ../pq-review-claude-17/pq18-reviewed.sha256 against cdd5c35. Record the delta, verify the 30 PQ-16/17 pins and check for runtime imports.

Review journal-v3-stage.cjs, journal-v3-codec.cjs and journal-v3-stage-tests.cjs. Independently exercise assessWithTemp across the matrix and inspect v2 stage, finish and recover for the two-child interruption case. Check explicit null absence versus read failure, torn/foreign temps, invalid-stage precedence, typed arrays, exact bytes, input preservation and string-only result fields. Confirm ordinary decode remains parent-only and assessInstall keeps its four string labels. Check that currentRelation never changes the decision, adjacent proof uses the full transition validator, longer gaps are endpoint-only, and failed adjacent proof cannot fall back. Measure KDF counts if practical.

Run node research/pq-18/journal-v3-stage-tests.cjs with PQ-01 and PQ-07 dependencies from the repository root. Try all fifteen suites where process identity inspection works. Codex passed 186 checks on Mac (58 stage, 36 codec, 26 byte, 66 model). Another 284 are prior results. Claude reproduced 447 on the preceding commit only. Keep synthetic ready flow separate from actual acquisition.

Record reviewed hashes, actual reruns, findings and the smallest next disconnected step in ../pq-review-claude-18/REVIEW.md. Consider stale-review detection over exact in-memory evidence before any filesystem integration. Keep adoption, execution and physical gates open.
