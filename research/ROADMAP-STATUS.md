# Phil roadmap status — December 11, 2026

Phil is in **software reliability and recovery validation**. The local wallet prototype exists; the newer reorg/evidence layer is deliberately disconnected from transaction execution. This is not yet a production-ready or real-funds migration wallet.

| Area | Current position | Remaining gate |
|---|---|---|
| Cryptographic wallet baseline | Local direct SLH-DSA-SHA2-128s verification and 2-of-3 authorization prototype | Independent cryptographic/implementation assurance, gas/fee work and genuinely separated signer custody |
| Storage and locking (PQ-16/17) | Bounded records, signer floors and host/process-aware locks; local transfer/signature exercises and Mac/Linux evidence recorded | Whole-directory rollback, physical power-loss/reboot evidence and operational recovery |
| Reorg handling (PQ-18) | Read-only collection, decision model, signer/coordinator evidence, one-use plans, source authority and retained attempts implemented | Account-wide action gate, live provider/ancestry/pending policy, source execution lease and F02-06 closure |
| Authenticated inclusion journals — just added | Sealed per-operation records, scanner authentication and staged recovery; four actual process-exit cases pass | Independent review, authoritative latest-revision/export policy, review of current-revision registration, live source adoption and remaining interruption recovery |
| Physical offline signer | Software-only work continues with disposable fixtures | Separate device, isolation rehearsal, real reboot and power-loss exercises |
| Privacy and future Ethereum compatibility | Research direction recorded; transfers in the current prototype are public | Separate reviewed proof/privacy implementation and compatibility study; no leanPCS/leanSPHINCS integration claim |
| Release | No production-readiness certification | Complete execution integration and review, operator recovery/backup procedures, broader audit and controlled release validation |

## What changed in this step

Added source-registered current-revision checks, separate research snapshot directories and no-op observation handling. Legacy journals remain unchanged. 151 relevant checks passed in the latest change, including four real child-process exits. Total recorded suite counts are 311, with 160 unchanged prior checks not rerun in this step. Test totals are evidence counts, not a percentage of production readiness.

Claude independently reproduced the 301-check baseline in review 08. The current-revision, directory-separation and no-op fixes await independent review. Earlier reviews identified and narrowed defects; none certified the product.

## Next sequence

1. Claude review of the latest boundary fixes and sealed-store implementation; resolve concrete findings.
2. Define a new source-session format and authoritative journal revision/export policy. Keep old observed journals unmigrated when their inclusion history is missing. Extend interrupted initialization/registration/recovery handling and quotas.
3. Validate read-only behavior against a real provider; settle ancestry and pending-transaction evidence, inner signature validation, account-wide dependencies and the execution lease. Keep action recommendations non-executable until these gates are reviewed.
4. Revisit the execution bridge only after those checks. Unlock reconciliation optimization stays deferred until reorg handling is sound.
5. Complete separate-device custody and physical durability rehearsals, then external assurance and release validation.

**Main point:** the next milestone is a reviewed, recoverable end-to-end reorg workflow—not deployment. Software-only work can continue, but it cannot establish the physical-custody or power-loss properties.


## GitHub publication

Research publication branch: `research/pq18-recovery-progress` in `lengyeltyler/genesis-phil`. Research sources, public test fixtures, reviews, recorded results and progress notes are published together. Dependencies, build caches and local runtime sessions are excluded. The branch is not a production deployment or approval to merge. See pq-18/REVIEW08-RESPONSE.md for this checkpoint.
