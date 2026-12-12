# Claude review 18 response

December 12, 2026 UTC. The active PhilPQ checkout and GitHub matched 37a22a8937819be2eb44b3898954538f1661d7b9 before editing. All 100 review hashes, 77 checkpoint entries, 41 source hashes and 30 baseline pins matched. The five original review files in ../pq-review-claude-18 are unchanged. Claude reproduced 470 previous checks on Linux, independently confirmed 56 temporary-image combinations and reported no correctness or safety bugs. The new recheck awaits independent review.

## Decisions

- R18-1. snapshotEvidence binds the stage, current, temp and both verified images by exact SHA-256. recheck independently validates the fresh stage and compares all five digests, the label and both relations. The tests distinguish two valid adjacent descendants with identical diagnostics, and a re-sealed child carried by a new valid stage. Re-sealing occurs only in disposable test fixtures.
- R18-2. The snapshot shares the existing assessment logic and verifies the stage once. Re-authenticating the child for unmatched current data remains a known cost. The reviewed paths use three scrypt derivations for exact matches and up to five for unmatched records per observation. Key reuse and the broader KDF decision stay deferred.
- R18-3. Confirmed absence uses explicit null. Empty evidence hashes as present. The snapshot rejects unbounded and non-Buffer observations other than null. Recheck marks unavailable fields stale. Future filesystem tests must distinguish ENOENT from permission, directory and other errors.
- R18-4. No relation API changes. The assessment recognizes exact parent and child before consulting relationToChild. Its direct-call results do not grant authority.

## Evidence and limits

Fresh macOS arm64 Node v22.14.0 passes total 203 across four suites. Stage 75 includes 17 new tests, with exact maximum-size digest checks, one-byte changes, null versus empty, valid versus torn, identical labels on different bytes, invalid stage and context, private inputs and frozen results. Codec 36, exact bytes 26 and observation/model 66 also passed. The new evidence uses disposable encrypted fixtures and a synthetic provider. No disk recovery or physical interruption was tested.

Eleven unchanged suites contribute 284 prior results only. Local /bin/ps remains restricted. Recorded total 487 across fifteen suites. Fourteen assembler flow checks use a fabricated clear pool. Real acquisition cannot issue a ready plan.

Unchanged means the supplied observations agree. It cannot detect changes restored between reads or establish the integrity of a caller-supplied review. It does not lift a preserve decision. Runtime v2, source adoption, recovery interruptions, lock-bound reinspection, legacy refusal and dispatch, quotas, export sizing, rollback, malicious password holders, provider and pending evidence, inner signatures, execution lease, custody, reboot and physical power loss remain open. No migration, signing, broadcasting or execution connection. F02-06 remains open and unlock optimization deferred.
