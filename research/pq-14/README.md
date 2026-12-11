# PQ-14: guided offline recovery

Adds an offline diagnostic and an explicitly confirmed lock-quarantine action for PQ-13-format disposable sessions. It does not repair signer state, rewrite witnesses, reset a vault, select a backup, sign, submit or rebroadcast a transaction.

Use the new PQ-14 coordinator when working with this recovery tool. It uses a shared recovery guard during service-lock acquisition/release; the older PQ-13 executable does not implement this guard. The underlying PQ-13 workflow, cryptographic contracts and signer code remain unchanged.

## Rehearsal workflow

Keep the separate PQ-13 chain process running. Start or resume the coordinator using:

```sh
node research/pq-14/server.cjs /absolute/session-directory /absolute/chain-directory/chain.json
```

For a new session, append `--create`, using a directory that does not yet exist. Continue using the PQ-13 interface and stop commands. After an unclean coordinator exit, do not erase state files to bypass an error.

Run offline recovery after stopping the coordinator:

```sh
node research/pq-14/recover.cjs /absolute/session-directory
```

Enter the lab password at the hidden prompt. The tool reports vault authentication, signer/witness consistency, journal-to-intent matching and lock-owner status. It will not inspect mutable state while a service-lock PID is active or unidentifiable. A PID is considered stopped only when the operating system reports ESRCH; PID reuse, permission errors, missing ownership data and empty write locks fail closed.

If every checked state file is consistent and all discovered lock owners are stopped, the CLI offers `QUARANTINE <plan-id>`. The plan ID binds the reviewed file hashes. Confirmation triggers a fresh inspection under the recovery guard, so a changed session invalidates the old plan. Eligible locks move into a private `recovery-evidence/locks-*` directory with a manifest. Their original bytes remain available. Vaults, signer states, witnesses and transaction journals are not changed. The service lock moves last.

After successful quarantine, start the PQ-14 coordinator, explicitly unlock and reconcile saved operations. Recovery never broadcasts automatically.

## Decisions when blocked

| Report | Meaning and next action |
|---|---|
| Service or signer PID active | Stop the owner normally. Do not clear a lock just because a UI looks idle. |
| Unknown PID, empty writer lock, or existing recovery guard | Ownership cannot be established. Preserve evidence and seek manual diagnosis; this tool will not override it. |
| Vault authentication/file access failed | Check password and the original session files. No reset or overwrite is offered. |
| Signer/witness pair unverified | The pair may be missing, changed or interrupted between writes. Preserve both; do not synthesize a witness from the current state or automatically roll back. |
| Journal unverified or missing | Preserve the journal and coordinator state. Do not replace an uncertain transaction with a new one. |
| No locks eligible | There is nothing to quarantine. Use normal coordinator startup or investigate the listed state issue. |

A crash during recovery may leave `recovery.guard` or a partially populated evidence directory. The tool refuses to steal its own abandoned guard. Lock movement is not a multi-file atomic transaction; already-moved locks remain preserved and unchanged data files remain available. General crash recovery for the recovery tool itself is not implemented.

## Validation

From the repository root:

```sh
node research/pq-14/run.cjs
node research/pq-14/guard-tests.cjs
```

The integration suite extends real coordinator-restart tests with live-owner refusal, incorrect password, changed-plan refusal, signer/witness mismatch, an empty unidentifiable lock, malformed journals, a symlinked witness and byte-for-byte lock quarantine. It then resumes the coordinator and completes an explicitly approved retry with the original transaction hash. Guard tests check exclusion of service startup and preservation of existing guards/live service locks.

Test modifications are made only to disposable fixtures. The tests restore those fixtures to their original saved bytes before proving the valid recovery path; the recovery tool itself performs no such repair. Test private sessions and their evidence archives are deleted after validation. Delivered results contain no passwords, keys, connection credentials or raw signed transactions.

## Remaining limits

These are offline consistency checks, not an audit, consensus verification, proof of freshness or rollback protection. A matching old vault/state/witness set can still evade rollback detection. The chain must stay running. Same-host malware or uncooperative programs can defeat local-file coordination; use only the cooperating PQ-14 coordinator during recovery. Unknown files and temporary files are not automatically selected or deleted. Proofs of physical isolation, actual power-loss safety, production password/backup policy and independently reviewed recovery remain outstanding.

No production Phil changes, new dependencies, algorithm changes or leanPCS/privacy functionality. Codex implemented and self-reviewed PQ-14; Claude has not reviewed it.
