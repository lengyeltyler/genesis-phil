# Review request 11: read-only snapshot classification

Review research/pq18-recovery-progress without modifying code or original results. Use a disposable copy for tests; no live wallets, secrets, signing, broadcasting, export writing or migration.

Start with REVIEW10-RESPONSE.md and SNAPSHOT-EXPORT-DESIGN.md. Compare against ../pq-review-claude-10/pq18-reviewed.sha256. Current code/docs and roadmap are pinned in results/current-revision-review.sha256.

Check snapshot-classifier.cjs and scanner integration: authentication under the registered ID, immutable transaction agreement, exact-envelope current, revision-order diagnostics, missing versus malformed evidence, specific refusals and no use of non-current data. Revision order is not ancestry or permission to export. Review proposed stage location, quotas, first export, concurrent advancement and guard recovery limitations before any writer is built. Existing mutable dependencies remain trusted within the process.

Fresh Mac checks: classifier 16, identity 13, sealed 36, evidence 33, assembler 32, stand-in flow 14 = 144. Prior unchanged 196: sealed crash 4, inclusion 32, model 66, authority 13, plan 54, plan crash 27. Recorded total 340 across twelve suites. Review 10 reproduced the prior 324. Rerun all twelve if practical, preserving original results; distinguish stand-ins from real acquisition.

Record exact hashes, actual counts, findings and smallest next disconnected step in ../pq-review-claude-11/REVIEW.md. All live-adoption, execution and physical-durability gates remain open.
