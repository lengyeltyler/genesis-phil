# Review request 21 — simulated recovery evidence bundle

Review a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record remote and local HEAD. The older Mac checkout at 68533db is stale. Preserve all original sources, probes and results. No real wallet, credentials, migration, signing service, broadcast, disk installation or export writer.

Read REVIEW20-RESPONSE.md and the review 20 section of JOURNAL-V3-PROPOSAL.md. Verify results/current-revision-review.sha256 from pq-18 and results/source-sha256.json from research. Compare ../pq-review-claude-20/pq18-reviewed.sha256 against 41cea9f. Check the 30 baseline pins and absence of runtime imports. The earlier v3 codecs and callback session should be unchanged.

Review journal-v3-bundle.cjs and journal-v3-bundle-tests.cjs. Independently recompute the bundle digest with UTF-16 sorting. Check the 13 exact inventory slots, bounds, name/type/identity refusals, ENOENT versus unavailable reads, strict JSON before context and AAD, exact owner bytes, generation and confirmation binding, snapshot classification and preservation, one-shot use and failure reasons. Exercise overlapping wrappers, release and reacquisition, changed inputs, stale handles, cloned sources and restoration. Assess simulated limitations separately from real filesystem requirements. Check the added classification cost.

Run node research/pq-18/journal-v3-bundle-tests.cjs from the repository root with PQ-01 and PQ-07 dependencies. Try all sixteen suites with process inspection available. Codex passed 259 fresh Mac checks (41 bundle, 90 stage, 36 codec, 26 bytes, 66 model). Another 284 are prior evidence. Claude reproduced the previous 502 only. Distinguish synthetic ready flow from actual acquisition.

Record hashes, reruns, findings and the smallest next disconnected step in ../pq-review-claude-21/REVIEW.md. Consider what remains before a disposable read-only inventory adapter. Keep adoption, execution and physical gates open.
