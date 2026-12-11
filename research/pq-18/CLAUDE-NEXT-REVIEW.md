# Review request 14: standalone exact-byte helpers and final scanner guard test

Review the latest research/pq18-recovery-progress checkpoint. Preserve code/results; run tests in disposable copies. No live wallets, secrets, migration, signing/broadcasting or export writer.

Read REVIEW13-RESPONSE.md, exact-bytes.cjs, exact-bytes-vectors.json, exact-bytes-tests.cjs, snapshot-classifier-tests.cjs and the updated proposals. Compare with ../pq-review-claude-13/pq18-reviewed.sha256. Current manifest includes the vector file and roadmap.

Check exact-byte Buffer semantics, encoded/decoded bounds, full-string pattern, decode/re-encode canonicality, pad-bit rejection and independent expected vectors. Verify no runtime store/scanner/classifier import the helper. Review empty-input scope and the absence of a format API. Check the private-load mid-scan test really reaches the second root check without changing shared exports. Runtime scanner/store/classifier code is unchanged.

Fresh Mac suites: exact bytes 26, classifier/scanner 26 = 52. Other eleven unchanged suites total 324. Recorded total 376 across thirteen suites. Review 13 reproduced the preceding 349. Rerun all thirteen if practical; keep stand-in ready-flow coverage distinct from real acquisition.

Record hashes, actual counts, findings and the smallest next disconnected step in ../pq-review-claude-14/REVIEW.md. v3/store/export integration and all adoption/execution/physical-durability gates remain open.
