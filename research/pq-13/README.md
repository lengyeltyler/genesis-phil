# PQ-13: restartable coordinator with explicit unlock

PQ-13 separates the disposable chain process from the coordinator/signing service. The coordinator can stop and restart against the same chain, restoring its account, prepared requests, partial signatures and submission history. It always starts locked. The chain process must remain alive; a durable chain restart is not implemented.

## Local rehearsal

Use the existing locked PQ-01/PQ-07 dependencies. All commands below run from the repository root. Use new directories for initial creation.

First terminal — start the disposable chain:

```sh
node research/pq-13/chain.cjs /absolute/new-chain-directory
```

It prints the private chain connection file path. Keep this process running.

Second terminal — create a coordinator session:

```sh
node research/pq-13/server.cjs /absolute/new-session-directory /absolute/new-chain-directory/chain.json --create
```

Enter a lab unlock password of at least 16 characters at the hidden prompt. Do not put a password in command-line arguments. This is a test policy, not a production password-strength recommendation. Initial creation builds only disposable keys/accounts. The service starts locked and prints its connection-file path.

Third terminal — open the interface:

```sh
node research/pq-13/cli.cjs /absolute/new-session-directory/connection.json
```

Use `unlock`, enter the password at the hidden prompt, then use the existing prepare/review/sign/submit/check workflow. `lock` removes the current in-memory signing access; `exit` only closes the interface. Two exact-digest approvals are still required for signing and a separate submission confirmation is required.

To stop just the coordinator cleanly:

```sh
node research/pq-13/stop.cjs /absolute/new-session-directory/connection.json
```

The encrypted vault and signer files are retained. Resume with the same paths, omitting `--create`:

```sh
node research/pq-13/server.cjs /absolute/new-session-directory /absolute/new-chain-directory/chain.json
```

A new connection credential is issued; reopen the CLI using the refreshed connection file and explicitly unlock again. Unlock verifies restored signatures, imports any matching journal written before the coordinator snapshot, and reconciles submitted requests. It does not automatically broadcast anything.

## Crash handling

An unclean coordinator exit leaves `service.lock`; startup refuses to take it over. There is intentionally no automatic lock deletion. The automated test clears only its own lock after observing that exact child process exit. For an interactive rehearsal, inspect the lock's process identity and confirm the process has stopped before manually clearing it. PID reuse means a matching numeric PID alone is not proof of ownership. Per-operation and signer locks may also remain if interrupted inside their critical sections; this milestone does not supply a general recovery screen for them.

Do not erase the vault, signer witnesses or journals to make a failed unlock succeed. Preserve the session for diagnosis. If the separate chain is lost, this disposable session cannot be resumed by launching a fresh chain; no implicit redeployment is performed.

## Storage and trust

Coordinator secrets and operation records are stored in an AES-256-GCM vault using a fixed lab scrypt configuration (N=32768, r=8, p=1). The vault contains the random passwords for the two existing encrypted test signers, the checkpoint publisher key and the relay key. Those are generated test secrets, never imported user keys. A single coordinator unlock consequently grants access to both same-host test signers; it does not provide independent custody or two-device security.

Files use mode 0600. Vault replacement uses temporary-file write, file fsync, atomic rename and directory fsync. The coordinator saves state after actions and before broadcasting. Submission journals remain separately durable and contain broadcast-capable transactions. An unlock scans them and checks they belong to the original recorded intent. The files are not jointly atomic; signer/witness interruptions still fail closed. Authenticated encryption does not prevent replay of an older valid vault, and paired rollback remains unresolved.

The chain and service listen on authenticated loopback endpoints. The chain endpoint deliberately exposes lab Ethereum RPC to its credential holder; do not expose either endpoint publicly. Passwords travel over same-host loopback to the service. A compromised local user/session or process can defeat this model. JavaScript secret erasure is best effort. There is no password reset, password-change flow, production backup policy, hardware isolation or power-loss certification.

## Reproduce

```sh
node research/pq-13/run.cjs
node research/pq-13/storage-tests.cjs
```

The restart suite creates a separate chain and repeatedly restarts the coordinator. It tests locked startup, failed unlock without rewriting state, restored partial approvals, reconciliation after restart, duplicate refusal, relock, a process exit between journal write and coordinator save, explicit dead-worker lock clearance, exact-transaction retry and refusal of a second active coordinator. The storage suite checks authenticated encryption and private-file handling. The hidden-input helper was exercised in a terminal and did not echo the input.

Evidence in `results/` contains no passwords, private keys, encrypted session stores, connection credentials or raw signed transactions. The runners stop their processes and delete their temporary sessions.

This is a new isolated research milestone, not a migration of prior sessions or the production Phil wallet. Existing cryptographic contracts and previous milestone sources are preserved. No privacy/leanPCS feature was added. Codex implemented and self-reviewed this milestone; Claude has not reviewed it.
