# PQ-16: bounded persistence and signer history

Addresses the two storage-growth findings in Claude review 02 (F02-01/F02-02). This is a new isolated lab format, not a migration utility or production release. Earlier source and review evidence are preserved.

## Storage model

- `keys.json`: encrypted, fixed-size unlock material plus enrollment/session binding. Created once; ordinary operation updates do not rewrite it.
- `operations/<id>.json`: independently encrypted operation records. Each write is capped at 256 KiB before replacing a file. Confirmed/reverted records omit duplicate signatures, calldata, display text and transient status prose. They retain intent and journal references.
- `operations-index.json`: authenticated count and session binding. Missing final records or sequence gaps fail closed. An authenticated new record written before its index update can be adopted; a missing indexed record cannot be silently forgotten.
- `journal/<id>.json`: existing exact signed-transaction journal. It retains the data needed to check inclusion or investigate a reorg. Compaction never deletes it.
- `signers/`: new encrypted signer/witness schema with a retained `{epoch, nonce}` floor and only current-epoch/current-nonce intents.

General encrypted-record writes enforce the same 4 MiB maximum as reads before opening a replacement file. Operation writes preflight their smaller cap. Oversize writes preserve the last readable file. The collection has an explicit 10,000-operation limit; reaching it refuses preparation rather than overwriting history. This is bounded per-record storage with a collection limit, not unlimited storage or a production archival policy. The history UI is not designed for unrestricted-size collections.

Key material can still be authenticated and read separately if operation history is damaged. Normal wallet unlock deliberately refuses inconsistent history; this separation is not permission to discard history or bypass the signer's intent ledger. A complete backup/restoration policy remains open.

## Signer compaction rule

Only the existing full review of trie proofs against an accepted checkpoint can supply an epoch/nonce advance. After exact request confirmation, the signer discards intents from earlier epochs or lower nonces and durably retains the new floor before producing a signature. Unverified claims and stale/lower epoch-nonce proofs cannot trigger pruning.

The signer preserves current-nonce transfer conflict detection. A current-nonce revocation remains a latch that blocks transfer signing, even for a previously cached transfer. Renewing a revocation window retains the latch and only the latest revocation response because each such request has the same effect: increment that spending nonce once. It does not accumulate one full signature per renewed window. Exact retries of the latest request still return its cached signature.

A newly accepted checkpoint is not a finality proof. If the chain regresses below the retained floor, signing fails closed instead of reopening the old nonce. This trades availability for avoiding fresh equivocation after pruning; finality/reorg policy is still unresolved. Rolling back the whole encrypted signer and witness pair can also roll back the floor. This change does not solve paired rollback or trusted-checkpoint independence.

## Run a new rehearsal

Use the existing separate PQ-13 local chain. Start the new coordinator with a NEW session directory:

```sh
node research/pq-16/server.cjs /absolute/new-session /absolute/chain/chain.json --create
node research/pq-13/cli.cjs /absolute/new-session/connection.json
```

The interface remains compatible; use `unlock` and the existing review/sign/submit commands. Stop with the PQ-13 stop tool and resume using PQ-16 server without `--create`. Use `pq-16/recover.cjs` for offline recovery of the new format. Legacy sessions are rejected at startup rather than converted. Do not overwrite an older session or attempt a key/state migration using these research scripts.

Both signers and the checkpoint publisher remain controlled by the same coordinator. Display wording now says this explicitly. This is a wording correction, not a fix for independent custody or machine-computable HTTP approvals.

## Reproduction

From the repository root with the existing pinned dependencies:

```sh
node research/pq-16/capacity-tests.cjs
node research/pq-16/floor-tests.cjs
node research/pq-16/http-tests.cjs
node research/pq-16/integration.cjs
node research/pq-16/soak-coordinator.cjs
node research/pq-16/soak-signer.cjs
```

The coordinator soak executes 105 real ETH/token transfers with 210 actual SLH-DSA approvals, actual account proofs and the local EVM. It checks compact records, stable unlock-material bytes, repeated lock/unlock and engine reconstruction at milestones. The integration runner separately checks actual service-process restarts and crash recovery.

The signer soak generates 500 actual revocation signatures with distinct windows at one proven nonce, using a frozen logical clock and a real proof fixture. It stresses repeated revocation renewal beyond the old capacity limit; it is not 500 network transfers. Consumed-nonce pruning is tested by the real coordinator transfers and dedicated floor tests. Floor tests use direct test-only EVM storage changes to create valid proofs of adversarial nonce transitions; those are not ordinary contract transitions.

The HTTP test uses actual routing and a stubbed workflow, preserving the distinction between availability tests and cryptographic evidence. Capacity tests use synthetic records to force bounds. No runner imports user keys or sends to public networks. Private test sessions are removed after tests.

## Open gates

F02-03 independent approval/publisher trust, F02-04/F02-05 lock creation/host identity, F02-06 reorg resolution, F02-07 gas assurance/migration, F02-08 paired rollback, F02-09 fee ceilings and F02-10 password/backup policy remain open. The same lab KDF parameters are retained; changing them is a separate versioned policy decision. No leanPCS/privacy functionality, production account change or independent audit is claimed. Claude has not reviewed PQ-16.
