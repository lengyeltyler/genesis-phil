# Review request 17 — interrupted installation diagnostics

Review a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record the remote and local commit IDs. The older Mac checkout at 68533db is stale. Preserve all originals and results. No live credentials, wallet access, migration, signing service, broadcasting, disk installation or export writer.

Read REVIEW16-RESPONSE.md and the review 16 section of JOURNAL-V3-PROPOSAL.md. Check results/current-revision-review.sha256 from pq-18 and results/source-sha256.json from research. Compare ../pq-review-claude-16/pq18-reviewed.sha256 against 324d763, identify the delta, and verify the 30 pinned PQ-16/17 modules and the absence of runtime imports.

Review journal-v3-stage.cjs and journal-v3-stage-tests.cjs. Independently check all four assessInstall labels. Validation failure including authentication must take precedence even with missing current or a matching child. Check exact parent, installed child, later genuine revision, foreign and malformed current, whitespace-only differences and correctly authenticated invalid transitions. Confirm ordinary decode remains parent-only. Verify private input handling, string-only outputs and no authority to install, replay or clear. Consider whether a fourth current authentication would add information and check the valid assessment KDF count.

Run node research/pq-18/journal-v3-stage-tests.cjs from the repository root with PQ-01 and PQ-07 dependencies. Try all fifteen suites where process identity checks work. Codex passed 163 on Mac (35 stage, 36 codec, 26 bytes, 66 model). Another 284 are prior results. Claude reproduced all 433 at the preceding commit only. Keep fabricated ready-flow separate from real acquisition.

Record reviewed hashes, actual reruns, findings and the smallest next disconnected step in ../pq-review-claude-17/REVIEW.md. Consider a pure temporary-image consistency model before any filesystem integration. Keep adoption, execution and physical gates open.
