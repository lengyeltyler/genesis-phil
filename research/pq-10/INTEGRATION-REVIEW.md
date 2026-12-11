# PQ-10 integration review — Codex, December 8, 2026

Scope: integration of PQ-09 Solidity, proof review, persistent signing and direct relay, with a local terminal interface. This is implementation self-review and automated regression evidence, not a Claude review or independent audit.

| Finding | Decision / evidence |
|---|---|
| A successful outer receipt can contain failed asset execution | Require the exact wallet result event; exercise a token changing to false-return behavior between simulation and broadcast. |
| Broadcast errors do not establish rejection | Compute the signed relay transaction hash before RPC submission; simulate a lost response after acceptance and reconcile its receipt. |
| A previously mined revocation can disappear | Detect missing/noncanonical receipt; downgrade status, block further submissions and explain that old signatures may be live again. Local rollback test passes. |
| Review, consent, signing and inclusion are different facts | Separate states and two signer-specific full-digest confirmations; explicit submission action. |
| Mutable coordinator data or duplicate approvals can undermine the review | Return copies, keep the operation map private, refresh proofs without changing signed fields, check contract digest, verify responses, reject duplicate signer and insufficient quorum. |
| Fee rejection differs from asset failure | Inject fee rejection after simulation; outer revert is classified separately. |
| Multiple same-host processes do not provide independent signers | Label the whole exercise single-host and disposable; retain the physical-device gate. |
| Current relay journal is not durable | Limit reconciliation claims to this process lifetime. A durable public operation/hash journal with restart/rebroadcast tests is the next software milestone. |

## Test evidence

`results/workflow.json` records 14 passing checks plus public operation snapshots. The suite uses real SLH-DSA signatures from the existing encrypted signer implementation and an actual local EVM. It covers ETH/token success, signing refusals, response forgery, accepted broadcast with lost response, token failure after successful simulation, fee-triggered outer revert, revocation, and chain rollback. It does not establish a cryptographic proof or production readiness.

## Decisions retained

Keep the existing standardized SLH-DSA-SHA2-128s pure-mode research profile and two-of-three authority model. Do not substitute an experimental hash-signature scheme or weaken recovery authority in this integration milestone. Keep contract and prior evidence files unchanged. Continue software validation without treating it as a replacement for independent review or isolated-device testing.

## Open blockers

Production account compatibility/migration, worst-case gas bounds, public-network state-root/finality trust, independent cryptographic/implementation audit, durable relay recovery, signer state/witness crash reconciliation, paired rollback, backup/password policy, and separate-device rehearsals remain open. Earlier Claude feedback is preserved in `research/pq-review-claude`; no new finding here is attributed to Claude.
