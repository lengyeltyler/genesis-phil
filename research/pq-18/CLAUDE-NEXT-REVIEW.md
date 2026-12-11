# Review request 12: export-state refusal and ancestry proposal

Review the latest research/pq18-recovery-progress checkpoint. Preserve implementation files and original results. Use disposable copies for reruns; no live wallets, secrets, signing, broadcasting, migration or export writer.

Read REVIEW11-RESPONSE.md, JOURNAL-V3-PROPOSAL.md, SNAPSHOT-EXPORT-DESIGN.md and ../ROADMAP-STATUS.md. Compare with ../pq-review-claude-11/pq18-reviewed.sha256. Current code/docs are pinned in results/current-revision-review.sha256.

Check the blanket lstat refusal before scan and before success, specific reason, locks and non-mutating behavior. Check the three new regression cases, especially the positive two-operation scan before invalidating the non-selected snapshot. The fork test intentionally records the unchanged v2 limitation. Store, classifier and registration formats have not changed.

Review the v3 digest-history proposal before implementation: envelope hashing, bounded prefix transitions, stage/recovery checks, current/ahead/diverged states, no migration, and explicit password-holder/coordinated rollback limits. Review single-owner source guard recovery routing and bounded quota walk; those are proposals, not implemented recovery guarantees. No writer exists.

Fresh Mac tests: classifier 22, evidence 33, assembler 32, identity 13 = 100. Prior unchanged 246: sealed 36, flow 14, sealed crash 4, inclusion 32, model 66, authority 13, plan 54, plan crash 27. Recorded total 346; review 11 independently reproduced the preceding 340. Rerun all twelve if practical, distinguishing fabricated ready-flow from actual acquisition.

Record exact reviewed hashes, actual counts, findings and smallest next disconnected step in ../pq-review-claude-12/REVIEW.md. All adoption, execution and physical-durability gates remain open.
