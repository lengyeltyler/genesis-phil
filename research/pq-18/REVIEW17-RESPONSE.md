# Claude review 17 response

December 12, 2026 UTC. The active PhilPQ checkout and GitHub branch both pointed to cdd5c35fbf0f6802cdb8b60fe11d27a086d9bebf before editing. All 99 review hashes, 76 checkpoint entries, 41 source hashes and 30 baseline pins matched. The five original files in ../pq-review-claude-17 are preserved unchanged. Claude reported no correctness or safety bugs and reproduced all 447 prior checks on Linux. The new model awaits independent review.

## Decisions

- R17-1. Added assessWithTemp with frozen string fields label, currentRelation and tempRelation. Only the verified pair and exact current and temporary bytes determine the label. The separate relation uses the same adjacent validator as checkTransition. A longer gap is endpoint evidence only. A later record, even a verified next revision, always preserves the stage. Unmatched bounded current bytes can add up to two scrypt derivations because the helper reopens both child and current. The older assessInstall still returns a string and does no extra authentication.
- R17-2. Exact matches require Node Buffers. Only null denotes confirmed temp absence. Undefined and non-Buffer temp values preserve. See the matrix in JOURNAL-V3-PROPOSAL.md.
- R17-3 and R17-4. Invalid stage still combines context and integrity failures. A valid result is momentary. Any future action must re-observe under locks and revalidate all bindings.

The v2 stage reader permits either committed image and finish rewrites a missing temp even after rename. A recovery interruption can therefore leave both current and temp equal to the child. The new model reports already installed with tempRelation after. It does not authorize clearing the stage or disposing of that temp. A torn or unrelated temp always blocks positive labels.

## Evidence and limits

Fresh macOS arm64 Node v22.14.0 passes total 186 across four suites. Stage 58 includes 23 new checks, with 16 matrix cells covering the parent, child, genuine next revision and missing current against absent, exact, torn and other temp images. Additional cases cover malformed inputs, strict Buffer handling, authentication and transition precedence, forks, longer gaps and input preservation. Codec 36, exact bytes 26 and observation/model 66 also passed. These runs use synthetic chain evidence and disposable fixtures. No actual v3 filesystem interruption was exercised.

The remaining eleven suites contribute 284 prior results only. Local /bin/ps remains restricted. Recorded total 470 across fifteen suites. The 14 assembler flow checks use a fabricated clear pool. Real acquisition cannot produce a ready plan.

Runtime v2 and all pinned modules are unchanged. Stale review protection, interrupted recovery, cost and shared runtime AAD, source-version refusal and single recovery dispatch, quotas, the 2 MiB export limit, rollback, malicious password holders, provider and pending evidence, inner signatures, execution lease, separate custody, reboot and power loss remain open. No migration, signing, broadcasting or execution connection. F02-06 remains open and unlock optimization stays deferred.
