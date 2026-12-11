# Disconnected versioned plan store

`plan-store.cjs` is a local persistence experiment, not a wallet entry point. It imports only filesystem, crypto hashing/randomness, assertions, existing cooperative locks and file-reading helpers. There is no signing, RPC, broadcasting or execution callback. No existing wallet directory is migrated.

## API

- `initialize(newDirectory, sourceSessionId)` requires a nonexistent directory under a private supported local parent. It creates metadata, an empty record directory and an index. A partially failed initialization is refused on reopen; there is no automatic reconstruction.
- `open(directory)` validates the marker and acquires an exclusive store-session lock. A second opener or any leftover service lock is refused. It does not clear locks. The returned handle exposes the methods below.
- `prepare({action, context, now, replacePlanId, ttlSeconds})` records a new plan. Actions are `review_exact_retry` or `review_revocation`, as proposed labels only. Replacing an existing record requires its exact current plan ID. Every new plan gets a random nonce, a hash-derived ID and the active store service instance. TTL defaults to 120 seconds and cannot exceed it.
- `read(operationId)` returns a frozen record after index/hash verification; it does not refresh evidence.
- `consume({operationId, planId, confirmation, currentContext, now})` requires `CONSUME-NO-EXECUTION <planId>`, the same active store instance, unchanged context and an unexpired ready plan. It commits consumed status and the attempt record in one staged transaction. Return value and persisted plan explicitly have no execution authority. The attempt outcome is `consumed_without_execution`, not submitted/confirmed.
- `reviewRecovery()` returns the staged transaction's exact byte hash, operation and resulting status. `recover({transactionHash, confirmation})` requires `RECOVER-NO-EXECUTION <hash>` and rolls forward only a consistent staged transition. It does not authorize an action. On reopening, any recovered ready plan still belongs to its old store instance and requires a new reviewed replacement.
- `close()` releases only the handle's own service lock. Closed handles cannot be used.

No methods are exported to sign, send, cancel a network transaction or execute a persisted plan.

## Context binding

Strictly accepted fields are: source session ID; trusted public-binding fingerprint; aggregate evidence fingerprint; operation ID; original transaction hash; wallet request digest; exact journal fingerprint; epoch/nonce; captured block number/hash/root/timestamp; requested validity end; and both slot-0/slot-2 signer revisions, state/witness fingerprints and retained checkpoint hashes.

These are caller-supplied assertions. The module validates shape/bounds and equality, not the cryptographic provenance or freshness of a caller's collection procedure. It does not compute an approval decision from those assertions. The source-wallet inspection lock instance must **not** be reused as an active plan lease. The new store's own instance is bound internally.

The injected `now` must come from a trusted clock in any future integration. Tests use deterministic integers. Evidence must be no more than 120 seconds old and not future-dated. Exact-retry preparation and consumption retain the 30-second window margin. Time checks and identical hashes do not prove that chain or signer state has remained unchanged.

## Bounds and format

- Marker: `Phil.PQ18.Session.v2`, kind `disconnected-plan-store`. Source session ID is a reference, not a migrated key authority.
- One canonical record per operation ID, IDs 1–10,000; maximum 10,000 records. Each record is at most **60 KiB**, below the design's 64 KiB envelope ceiling.
- One hash index, at most **2 MiB**; each entry points to the exact canonical record bytes. Missing or stale individual records are detected.
- At most one global staged transaction (**128 KiB**), one record staging file (**60 KiB**) and one index staging file (**2 MiB**) during a serialized commit.
- Worst-case canonical record budget is 10,000 × 60 KiB (about 586 MiB), plus bounded index/staging/metadata and cooperative lock overhead. Full-capacity performance is not benchmarked or reserved on disk.
- `Phil.PQ18.PlanRecord.v2` retains an `attempts` array containing the complete plan and no-execution attempt for every consumed plan. Replacement copies that history unchanged; consumption appends one entry. The current `attempt` field duplicates the last entry when consumed. Earlier unconsumed plans are not retained. This is bounded attempt evidence, not a complete audit log of all preparations.
- At most **16 consumed attempts per operation**, also subject to the 60 KiB record ceiling. Preparation reserves space for the next attempt and refuses when capacity is exhausted. There is no eviction, reset, pruning or automatic migration. Existing v1 stores and their recovery requests are refused without modification; use a newly initialized disposable v2 store.
- History preservation is an API/staged-commit property, not protection against same-user file replacement or whole-directory rollback. Full earlier plan contexts are retained so an attempt can be interpreted after a later plan changes context.
- Strict field sets reject raw transactions, secret fields and arbitrary payloads. Public metadata is stored unencrypted in owner-private files; it can still be privacy-sensitive.

## Commit protocol

Hold the live store lease, then the store action lock, then the writer lock. Validate the current index and directory inventory. Preflight record, transaction and index sizes. Write and fsync a complete exclusive `transaction.staging`, binding the prior index hash, prior record hash, full prior record (or null) and full next record. The stage schema is now `Phil.PQ18.PlanTransaction.v2`; older pending stages are refused and preserved, with no automatic migration or deletion. Quiescent v2 stores retain their record/index formats.

Write/fsync the bounded record staging file and atomically rename it over the canonical record; fsync its directory. Write/fsync and rename the next index; fsync the store directory. Remove the transaction stage and fsync again. Consumed status and the no-execution attempt are fields of the same next record.

Once a stage exists, ordinary operations refuse. Reviewed recovery validates that the actual record and index each match the permitted prior/next states, that unrelated index entries are unchanged, and that any temporary files match the staged next bytes. It completes the remaining renames and clears only the committed transaction stage. A successful returned consume means the durable commit completed; an interrupted call requires inspection, not automatic retry.

The active handle also remembers attempted plan IDs, so restoring an older ready record/index within that same handle does not silently permit another consume. New store instances reject older plans. This is not general tamper-proof storage, cross-machine anti-rollback or a defense against hostile same-user code. Index hashes are consistency checks, not authentication under an independent key.

## Tests and limits

Run `node research/pq-18/plan-tests.cjs` from the repository root. The suite covers one-use consumption, field changes, expiry, service-instance changes, concurrent opener refusal, explicit replacement, indexed corruption/missing records, size/shape limits, and staged interruption/recovery after stage, record and index writes.

Interruption tests inject exceptions at explicit durable boundaries and close/reopen the handle. They are **not process-kill or power-loss tests**. A real killed process can leave cooperative locks. Plan-store-specific reviewed lock recovery is now implemented separately in `plan-lock-recovery.cjs`; ordinary open still fails closed. See PLAN-LOCK-RECOVERY.md for the later actual process-crash tests. The existing wallet recovery tool must not be pointed at the new plan-store format. Torn staging is also blocked pending review. No network, production, full-capacity or independent-audit claim follows from these tests.

Before execution integration: independent review; source-wallet/session and raw authorization validation; live coherent revalidation; actual execution-service binding; account-wide dependency gate; pending relay policy; a separately specified durable pre-send uncertain attempt; and independent review of the now-implemented plan-store crash/lock recovery. Unlock optimization remains deferred.


## Review 06 transition validation

Both commit and reviewed recovery validate the old-to-new transition. Initialization requires generation 1, a ready plan and empty history. Later transitions require the same operation, consecutive generation and exact previous-record hash. The full earlier attempt history must be a deep-equal prefix. Preparation must keep its length unchanged and create a distinct plan; consumption must preserve the current plan, move ready to consumed and append exactly one attempt.

The staged prior record is bound by `previousHash` and the pre-transition index hash. Keeping it allows this validation even after the on-disk record has already been replaced. Each record remains capped at 60 KiB; the two-record stage is capped at 128 KiB. The index and recovery-evidence quotas are unchanged. These are consistency checks, not authentication against hostile whole-directory replacement.

The generic store is still a disconnected assertion store. It does not itself claim source authority; the assembler additionally requires the registration documented in PLAN-AUTHORITY.md.
