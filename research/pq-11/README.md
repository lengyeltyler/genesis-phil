# PQ-11: durable submission recovery

Local research only. Adds a disk-backed transaction journal and a recovery process to the PQ-10 workflow. The original Solidity, cryptography, reviewer and persistent signer files remain unchanged. No leanPCS support or private transfers are claimed.

## Reproduce

Using the existing locked PQ-01/PQ-07 dependencies, from `research/pq-01`:

```sh
node ../pq-11/run.cjs
node ../pq-11/regression.cjs
```

From the repository root, the optional terminal rehearsal is:

```sh
node research/pq-11/cli.cjs
```

It has PQ-10's prepare/review/sign/submit/check commands plus `retry ID`. Retry requires the full `REBROADCAST <hash>` confirmation and resends the stored bytes only. It never allocates another nonce, changes the recipient, changes the fee, or asks a signer for a replacement. Confirmed or reorged transactions cannot be retried through this path.

## Durability and recovery

Before the first broadcast, save the exact signed relay transaction, hash, wallet request, expected digest and enrollment binding. Writes use a new file, file fsync, atomic rename and directory fsync; records have mode 0600 and a 2 MiB limit. Creation refuses to overwrite an existing journal. Parsing checks the signed transaction, destination, relay, chain, raw hash and decoded request before using saved data.

Recovery needs the journal, a separately trusted enrollment binding and access to the same chain. It does not need private keys. It verifies chain ID, genesis and account codehash, fetches the exact transaction and canonical receipt, checks the expected digest and result event, and saves the resulting local observation. A missing receipt is unknown, not failed. An observed receipt that disappears is reorged, not automatically resubmitted. A successful outer receipt with a false transfer event remains an asset failure.

One action lock excludes competing recovery actions on a record. A process dying while holding it leaves a lock. There is no automatic lock stealing. The test explicitly waits for its child to exit, demonstrates that recovery is refused, then clears that exact abandoned lock before trying again. Production lock-owner identity and a user-facing recovery procedure remain work to do; PID alone is insufficient because PIDs can be reused.

## What was tested

The recovery runner starts separate Node processes. One is terminated immediately after the parent chain returns acceptance of a broadcast, before that process can save the receipt/status. A fresh process reconstructs the outcome using only disk records and RPC access. Other checks cover interruption before send, wrong confirmation, duplicate inclusion, modified request/hash, truncated or symlink records, wrong binding/chain and removal of a confirmed revocation. The regression runner reuses the 14 PQ-10 scenarios against the new workflow.

The parent process keeps the disposable local EVM alive while recovery workers exit. This is actual recovery-process termination, not a complete wallet restart, whole-machine failure or durable node restart. The interactive CLI still hosts its chain in-process; closing it stops that chain and destroys its disposable signer stores. Starting a new rehearsal does not reconnect to the old chain. The next integration step is a separately running lab node and coordinator resume mode with a clear lock-recovery screen.

## Limits and data handling

A signed transaction is a broadcast-capable artifact, even though it contains no private key. Do not publish live journals. Test runners delete their private temporary directories; delivered evidence contains only public request/status snapshots, never raw signed transactions or signer stores. The interactive rehearsal retains journals in a dedicated OS temporary directory, shown on submission.

Local journal integrity checks do not authenticate the entire journal or prevent coherent rollback. An attacker controlling the machine can replace trusted bindings or erase observations; this work does not solve signer/witness paired rollback. Filesystem/fsync behavior has not been validated against actual power loss. RPC observations are trusted local-chain observations, not consensus proofs or Ethereum finality. Locks are per record; a global relay allocator supporting multiple coordinators is not implemented. These limitations preclude production use.

PQ-11 was implemented and self-reviewed by Codex. Claude has not reviewed this milestone. No public network, user keys or real assets were used.
