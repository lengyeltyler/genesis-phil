# Phil roadmap status — December 12, 2026 UTC

Phil is in **software reliability and recovery validation**. The local wallet prototype exists; the newer reorg/evidence layer is deliberately disconnected from transaction execution. This is not yet a production-ready or real-funds migration wallet.

| Area | Current position | Remaining gate |
|---|---|---|
| Cryptographic wallet baseline | Local direct SLH-DSA-SHA2-128s verification and 2-of-3 authorization prototype | Independent cryptographic/implementation assurance, gas/fee work and genuinely separated signer custody |
| Storage and locking (PQ-16/17) | Bounded records, signer floors and host/process-aware locks; local transfer/signature exercises and Mac/Linux evidence recorded | Whole-directory rollback, physical power-loss/reboot evidence and operational recovery |
| Reorg handling (PQ-18) | Read-only collection, decision model, signer/coordinator evidence, one-use plans, source authority and retained attempts implemented | Account-wide action gate, live provider/ancestry/pending policy, source execution lease and F02-06 closure |
| Authenticated inclusion journals | Sealed per-operation records, scanner authentication and staged recovery; four actual process-exit cases pass | Independent review of snapshot classification and export/recovery design, live source adoption and remaining interruption recovery |
| Physical offline signer | Software-only work continues with disposable fixtures | Separate device, isolation rehearsal, real reboot and power-loss exercises |
| Privacy and future Ethereum compatibility | Research direction recorded; transfers in the current prototype are public | Separate reviewed proof/privacy implementation and compatibility study; no leanPCS/leanSPHINCS integration claim |
| Release | No production-readiness certification | Complete execution integration and review, operator recovery/backup procedures, broader audit and controlled release validation |

## What changed in this step

Claude review 20 reproduced all 502 prior checks on Linux at 41cea9f. The new in-memory model binds 13 inventory observations, public context, a simulated hold generation and snapshot classification to one confirmation. A changed bundle or lost hold returns a reason without a decision label. The model cannot acquire filesystem locks, establish owner liveness or change files. Runtime storage and scanning remain v2.

Fresh Mac passes total 259 across five suites. Eleven unchanged suites contribute 284 prior checks, for 543 recorded across sixteen suites. See the [review response](pq-18/REVIEW20-RESPONSE.md).

## Next sequence

1. Obtain [independent bundle review](pq-18/CLAUDE-NEXT-REVIEW.md) and resolve findings before considering a disposable read-only inventory adapter.
2. Define a new source-session format and authoritative journal revision/export policy. Keep old observed journals unmigrated when their inclusion history is missing. Extend interrupted initialization/registration/recovery handling and quotas.
3. Validate read-only behavior against a real provider; settle ancestry and pending-transaction evidence, inner signature validation, account-wide dependencies and the execution lease. Keep action recommendations non-executable until these gates are reviewed.
4. Revisit the execution bridge only after those checks. Unlock reconciliation optimization stays deferred until reorg handling is sound.
5. Complete separate-device custody and physical durability rehearsals, then external assurance and release validation.

**Main point:** the next milestone is a reviewed, recoverable end-to-end reorg workflow—not deployment. Software-only work can continue, but it cannot establish the physical-custody or power-loss properties.


## GitHub publication

Research publication branch: `research/pq18-recovery-progress` in `lengyeltyler/genesis-phil`. Research sources, public test fixtures, reviews, recorded results and progress notes are published together. Dependencies, build caches and local runtime sessions are excluded. The branch is not a production deployment or approval to merge. See pq-18/REVIEW20-RESPONSE.md for this checkpoint.
