# Phil PQ-16 results — December 10, 2026

Completed the new bounded-persistence research format addressing Claude review 02's F02-01 and F02-02. Writes can no longer replace readable files with files above their read cap. Unlock material is stored separately from growing operation history. Terminal operations compact duplicate large fields while preserving journals and signer-slot labels. Signers retain a proof-derived epoch/nonce floor and current-nonce conflict/revocation protection.

## Completed validation

| Evidence | Result and scope |
|---|---|
| Coordinator soak | 105 actual ETH/token transfers, 210 real SLH-DSA approvals, local EVM/proofs, repeated lock/unlock, engine reopen after 35/70 transfers and final reopen after 105. |
| Stored sizes in coordinator soak | Maximum compacted operation file 3,232 bytes; maximum signer file 36,875 bytes. Unlock-material file unchanged byte-for-byte. |
| Signer soak | 500 actual signatures for distinct revocation windows at one proven nonce, using a frozen logical clock. Maximum signer file 36,863 bytes; one revocation intent retained; cached retry identical; current-nonce transfer still refused. This is not 500 on-chain transfers. |
| Floor protections | 9 checks: current-nonce conflict protection, proof-derived pruning, rejection of regressed proof state and unproven claims, revocation latch and next-nonce release. Adversarial transitions use test-only EVM storage changes. |
| Capacity/index | 8 checks: oversize refusal preserves previous files, an authenticated orphan record can update an older index, missing records fail closed, compacted labels survive reload, history corruption leaves unlock material readable. |
| Integration | 29 coordinator/recovery checks, including separate-process restart and crash between journal write and operation save. |
| Legacy compatibility | 2 checks: old formats are refused before RPC or new-file creation; no silent migration. |
| HTTP regression | Prior malformed-credential failure reproduced in the old entry point; new entry point rejects malformed credentials, stays available, accepts valid credentials and stops cleanly. Workflow stubbed for this routing test. |

The targeted suites total 48 checks, plus the HTTP regression and both long soaks. The long runs completed during the interruption; their final result artifacts were checked on December 10. A preliminary coordinator soak was stopped when the authenticated operation index was added, then restarted to completion. Later changes preserving historical signer-slot labels were checked by the focused capacity suite; they do not alter signer pruning or transaction authorization.

All 214 prior packet research files other than the intentionally evolving roadmap were verified unchanged. No cryptographic contract, signature algorithm or dependency changes were made. Previous formats and Claude's original reproductions remain available for comparison.

## Use and limits

Use `research/pq-16/server.cjs` with a NEW disposable session directory, the existing separate local-chain connection and `--create`. Use the PQ-13 interface/stop commands and PQ-16 recovery tool. Old sessions are not auto-converted, and this is not a recovery tool for an already oversized legacy vault.

Each operation is capped at 256 KiB; general encrypted records at 4 MiB. The collection explicitly stops at 10,000 operations without overwriting history. This is not unlimited history or a completed archival/backup policy. Ordinary unlock still refuses inconsistent operation history even though unlock material remains separately readable.

Proof-driven pruning is not finality. A chain regression below the retained floor stops fresh signing; paired rollback can roll back the floor itself. Same-host custody, coordinator-issued checkpoints, machine-computable HTTP approvals, lock ownership/crash handling, reorg resolution, gas assurance, fee limits and production KDF/backup policy remain open. The checkpoint wording is more accurate, but trust independence is not fixed.

No privacy/leanPCS implementation, real funds, user keys or production deployment. Codex implemented and validated this response; Claude has not reviewed PQ-16. The next build priority is owner-complete, host-bound lock handling (F02-04/F02-05), while preserving evidence and refusal on ambiguous ownership.
