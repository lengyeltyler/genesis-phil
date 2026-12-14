# Phil roadmap status — December 14, 2026 UTC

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

Claude independently ran 120 checks at 9dc84bf. Linux installation restrictions prevented the rest. The [relay experiment](pq-18/RELAY-LEDGER.md) now verifies transaction and receipt roots, checks spend and control nonces, and follows four consumptions from a fresh key. A remembered tip catches older directory copies while the parent process survives.

Linux CI passed all 761 across 19 suites at 162be2e. Mac passed 477 fresh checks. Eleven unchanged suites contribute 284 prior Mac results. See the [response](pq-18/REVIEW28-RESPONSE.md) and [Linux CI evidence](pq-18/results/linux-edr-comparison.json). No positive recommendation exists.

## Next sequence

1. Obtain [review 29](pq-18/CLAUDE-NEXT-REVIEW.md) of the root checks, custody simulation and sanitized Linux results.
2. Define the independent witness and authenticated enrolled operation history required for [A3](TESTNET-MVP.md). Keep missing or stale evidence blocked across restart.
3. Complete authorization, authoritative storage and disconnected reorg rehearsals before separately reviewing the execution bridge. Keep unlock optimization deferred.
4. Demonstrate a fresh testnet wallet, two approvals, a test ETH transfer and restart recovery only after the bridge and network gates pass. Beta UX, physical custody, rollback and production assurance remain separate.

## GitHub publication

Research publication branch: `research/pq18-recovery-progress` in `lengyeltyler/genesis-phil`. Research sources, public test fixtures, reviews, recorded results and progress notes are published together. Dependencies, build caches and local runtime sessions are excluded. The branch is not a production deployment or approval to merge. See pq-18/REVIEW28-RESPONSE.md for this checkpoint.
