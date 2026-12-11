# PQ-08: persistent local-lab signer

Research only. Uses fresh disposable test keys, random high-entropy test passwords and an in-process local chain. No public deployment or user key handling.

## Reproduce

Install the locked PQ-07 proof dependencies if not already present, then run from `research/pq-01` with its pinned dependencies:

```sh
node ../pq-08/run.cjs
```

The runner reuses PQ-07's proof/review checks and unchanged PQ-06 contracts. It additionally creates two encrypted signer stores and separate witness files in a private temporary directory, runs signing/inspection in fresh child processes, restores backups and tests rollback. Temporary keys, encrypted stores, passwords and backup files are excluded from results and removed in the runner's finally block. Only public proof/display/receipt data is saved.

`signer.cjs` provides the persistence API. `worker.cjs` is a TEST DRIVER that automatically confirms disposable requests; it is not a user-facing signer, unattended signing policy or production service. It receives its lab password/request through stdin, not command-line arguments. Do not run it with user keys.

## Storage and password policy

The entire state, including secret key, pinned checkpoint publisher key, enrollment, latest checkpoint, and spending-intent ledger, is encrypted with AES-256-GCM. Associated data binds version/KDF parameters/salt/IV. Fresh random salt (16 bytes) and IV (12 bytes) are used for every saved revision.

The fixed lab KDF is scrypt N=32768, r=8, p=1 with a 32-byte output and a 64 MiB implementation allocation cap. Tests use random 32-byte passwords encoded as hex. This is NOT a chosen production human-password policy, benchmarked device budget or recommendation for user backups. Unknown KDF parameters are rejected before derivation. Public state/backup files have a 2 MiB input/output cap; there is no production journal-compaction policy, so capacity exhaustion fails closed.

Writes use exclusive temporary files, fsync, atomic rename and directory fsync. State, witness and lock files are created with mode 0600; directories are private. These properties were exercised on this Mac, not certified across filesystems/operating systems or power-loss conditions. Host malware, swap inspection, debugger access and reliable memory erasure are out of scope. Buffers are overwritten where possible, but JavaScript strings/copies can remain in memory.

## Durable intent and restart behavior

The signer verifies the packet using its stored trusted checkpoint, checks that its public key belongs to the proved key set, displays the same immutable reviewed request, and obtains exact-digest confirmation. It records `(epoch, spend nonce) -> digest` durably before producing a signature. A different digest at that epoch/nonce is refused. After local signature verification it stores the full response durably before returning it.

A fresh process can resume the same digest after an interruption, or return the exact cached response. Every request still needs current proof review and confirmation; the cache does not bypass those gates. Intent records are deliberately not cleared merely because a request expired or a caller asks. This is conservative and can reduce availability; conflict resolution and safe ledger compaction remain future policy work.

Fault tests inject exceptions after intent persistence and after response persistence; fresh processes then reload. These are controlled interruption tests, not physical power-loss tests. A separate stale-lock test models a leftover exclusive lock and demonstrates fail-closed refusal. Locks are never silently removed by age or PID guessing. The test harness removes only its own synthetic test lock.

## Witness and backups

The witness records signer ID, revision and SHA-256 of the encrypted state file. It is expected to be independently integrity-protected. In this lab it is only a separate local file, so it is not robust protection against an attacker controlling the host.

State-only rollback is detected when the current witness is preserved. Restoring BOTH an older state and older witness is explicitly tested and goes undetected. This negative control is part of the result, not a passing rollback-security claim.

State and witness updates are separate durable writes, not one atomic transaction. Interruption between them causes a mismatch and refusal. No automated reconciliation exists. Recovery must establish which revision is trustworthy; do not "fix" a mismatch by recalculating the witness from any supplied old state.

Backup export preserves the exact current encrypted state. Restore requires an absent active state file and a matching current witness. An older backup cannot be restored against a newer witness. If no matching current backup is available, this lab API fails closed rather than discarding signing history. A production recovery design needs independently authenticated witness availability, recovery/compaction policy and usability testing.

## Checkpoint publisher

A separate fresh SLH key signs the canonical checkpoint/enrollment record in the lab. Its public key is pinned during explicit setup and stored inside the encrypted signer state. Updates must retain enrollment, be fresh, advance monotonically, and not conflict at the same height. A lower signed checkpoint is rejected. The source is trusted to supply the correct chain state; its signature authenticates the publisher, NOT Ethereum consensus or finality.

The publisher private key is held only in the test harness, independently generated from the three wallet keys, and erased where possible after the run. It grants no on-chain spending or key-rotation authority. Enrollment of that publisher key is itself trusted setup. Publisher rotation/recovery and a production source-authentication/finality policy are not implemented.

## Results and limits

`results/pq08.json` records proof-review refusals, persistence scenarios (including the undetected paired rollback), and real ETH/token transfer receipts. Test secrets and encrypted backups are not delivered in the packet. Prior dependency advisories and hardware/audit/gas-bound limitations remain. Claude has not reviewed PQ-08.
