# Review request 20 — private review session and context digest

Start from a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record remote and local HEAD. The old Mac checkout at 68533db is stale. Preserve original reviews, probes and result files. No real wallet, credentials, migration, signing service, broadcasting, installation or export writer.

Read REVIEW19-RESPONSE.md and the review 19 section of JOURNAL-V3-PROPOSAL.md. Verify results/current-revision-review.sha256 from pq-18 and results/source-sha256.json from research. Compare ../pq-review-claude-19/pq18-reviewed.sha256 against 72a9d5d. Check the 30 baseline modules, schema exports and absence of runtime imports.

Inspect journal-v3-stage.cjs and journal-v3-stage-tests.cjs. Independently derive contextDigest from the six documented fields. Check scope order, identity, version and password boundaries, explicit contextDigest reporting and unchanged exact-byte behavior. Review openReviewSession and decide for private capture, source reuse, refusal of outside reviews, changed raw evidence, invalid stage, failed reads, nested calls and one-shot behavior. Distinguish a trusted low-level comparison from the session boundary. Confirm the restoration limitation and consider the trust required of the observation source. No real lock or recovery authority exists.

Run node research/pq-18/journal-v3-stage-tests.cjs from the repository root with PQ-01 and PQ-07 dependencies. Try all fifteen suites where process inspection works. Codex passed 218 Mac checks (90 stage, 36 codec, 26 bytes, 66 model). Another 284 are prior results. Claude reproduced 487 at the previous checkpoint only. Distinguish synthetic ready flow from real evidence.

Record hashes, actual counts, findings and the smallest next disconnected step in ../pq-review-claude-20/REVIEW.md. Consider what source authority and inventory evidence must join the model before filesystem adoption. Keep all execution, adoption and physical gates open.
