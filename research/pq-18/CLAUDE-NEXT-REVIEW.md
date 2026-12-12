# Review request 16 — v3 domain separation and in-memory journal stages

Start from a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record the full GitHub HEAD and local HEAD. The older Codex checkout at 68533db is stale. Preserve all sources and recorded results. No live wallets, real credentials, migration, signing service, broadcasting, storage adoption or export writer.

Read REVIEW15-RESPONSE.md, JOURNAL-V3-PROPOSAL.md and SNAPSHOT-EXPORT-DESIGN.md. Verify results/current-revision-review.sha256 from pq-18 and results/source-sha256.json from research. Compare ../pq-review-claude-15/pq18-reviewed.sha256 with d9ab6de, then identify the delta and check the 30 baseline modules. The review-15 probe uses old AAD. Preserve it unchanged and use a separate probe for this revision.

Review journal-v3-envelope.cjs, journal-v3-codec.cjs, journal-v3-stage.cjs and both test suites. Independently derive the AAD and size limits. Check type, scope and ID binding, cross-domain refusal after relabeling, strict hex and base64, duplicate fields, maximum and one-over vectors, exact private bytes, immediate parent matching, transition revalidation and reseal refusal. Check the distinction between longer-gap endpoint agreement and adjacent proof. Confirm no runtime store, scanner or export imports.

With PQ-01 and PQ-07 dependencies available, run node research/pq-18/journal-v3-stage-tests.cjs and node research/pq-18/journal-v3-codec-tests.cjs from the repository root. Try all fifteen suites with process inspection available. Codex ran 149 checks on Mac (21 stage, 36 codec, 26 bytes, 66 model). Another 284 are prior results. Claude reproduced 411 at the previous commit only. Separate synthetic ready flow from real acquisition.

Record hashes, actual counts, findings and the smallest next disconnected step in ../pq-review-claude-16/REVIEW.md. Consider an in-memory decision model for interrupted installation only after these checks. No disk writer, migration, execution or physical durability claim.
