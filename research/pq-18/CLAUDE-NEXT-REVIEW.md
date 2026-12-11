# Review request 13: reserved source names and exact-byte ancestry amendment

Review the latest research/pq18-recovery-progress checkpoint. Preserve code and original results; use disposable copies for tests. No live wallets, secrets, signing, broadcasting, migration or export writer.

Read REVIEW12-RESPONSE.md, JOURNAL-V3-PROPOSAL.md, SNAPSHOT-EXPORT-DESIGN.md and ../ROADMAP-STATUS.md. Compare with ../pq-review-claude-12/pq18-reviewed.sha256. Current code/docs are pinned in results/current-revision-review.sha256.

Check bounded root iteration, exact allowlist with case-insensitive reserved prefix, specific refusals, no symlink following, artifact preservation and lock release. Existing scanner validation still owns the three known names. Tests use a distinct mixed-case name to work on both case-sensitive and case-insensitive filesystems.

Review exact stored-byte hashing, stage base64 byte preservation, re-sealing prohibition, and future source-version/legacy-tool gating before any v3 code. These are proposals, not implemented guarantees. Pinned modules, sealed-store and classifier format remain unchanged; no export writer exists.

Fresh Mac checks: classifier 25, evidence 33, assembler 32, identity 13 = 103. Prior unchanged 246: sealed 36, flow 14, sealed crash 4, inclusion 32, model 66, authority 13, plan 54, plan crash 27. Recorded total 349; review 12 reproduced the prior 346. Rerun all twelve if practical, distinguishing stand-in ready-flow from actual acquisition.

Record hashes, actual rerun counts, findings and the smallest next disconnected step in ../pq-review-claude-13/REVIEW.md. All live-adoption, execution and physical-durability gates remain open.
