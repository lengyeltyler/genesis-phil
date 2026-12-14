# Review 28 — relay history and local-node reconciliation

Use a fresh disposable clone of lengyeltyler/genesis-phil on research/pq18-recovery-progress. Record remote and clone HEADs. The old Mac checkout at 68533db is stale. Preserve originals. No public RPC, real keys, wallet signing, deployment or execution bridge. Only disposable in-process Hardhat driver traffic is in scope.

Read REVIEW27-RESPONSE.md, RELAY-LEDGER.md, LOCAL-NODE-CAPABILITIES.md and ../TESTNET-MVP.md. Verify results/current-revision-review.sha256 from pq-18, results/source-sha256.json from research and the 30 baseline pins. Compare all 176 review-27 hashes against bb52387753e88578cddb6d2c658df178ade3560c and check preservation of nine review files. Verify import isolation and unchanged collector, decision, assembler and frozen reader.

1. Follow RELAY-LEDGER.md in a throwaway copy with native Linux EDR 0.26.0. Do not copy Mac dependencies. Verify the original chain pin, read-only boundary, driver setup and three-process comparison for both suites. Report unavailable native support separately from mocks or CI.
2. Check exclusive writer and abandoned lock behavior, exact signed records before submission, gaps, replacements, receipt history, partial commits and independent restart. Distinguish a clean reopen from interruption. Assess trust in the supplied header and limitations of coordinated rollback.
3. Check actual nonce 3 and beyond, all predecessors, queued and foreign transactions, orphan and reinclusion, changing views, signed field mismatches and deadlines. Verify synthetic complete intents reach relay rules and no result can authorize execution.
4. Try all 19 suites. Report actual passes, skips, mock responses, synthetic intents, timing metadata and the 14 fabricated ready cases separately. Mac recorded 446 fresh plus 284 prior. Count repeated EDR checks once.

Record hashes, counts, findings and a cohesive next A3 step in ../pq-review-claude-28/REVIEW.md. Identify the minimum trusted source and account coverage for a non-synthetic local review. Keep unknowns blocked and adoption, execution and physical gates open.
