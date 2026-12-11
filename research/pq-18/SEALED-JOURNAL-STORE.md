# Sealed journal store: disconnected research

December 11, 2026. Independent review pending. No live wallet migration or transaction execution.

## Scope and trust

One new directory stores one operation's observation journal. `initialize` accepts only never-observed legacy metadata through the existing pure `begin` validator; it refuses an existing directory and does not migrate observed history. `advance` accepts only an actual collector result for the exact trusted operation/prior-inclusion scope. There is no arbitrary record-write API.

Sealing reuses PQ16's existing scrypt/AES-GCM storage routine and the session password. The authenticated plaintext binds the format version, source session ID, authoritative plan-store ID, operation ID, full public chain/account binding, revision, previous sealed-record digest and complete journal. The original transaction/request/digest cannot change through an update. Prior inclusion cannot disappear. Stored data still requires structural validation after authentication.

This proves integrity under the session password, not independent writer attestation, proof of chain finality, protection from a password holder, or protection from whole-directory rollback. Independent signer custody, inner SLH signature checks and trusted provider canonicality remain unresolved. Decrypted JS objects/strings are not guaranteed to be erased, although existing storage helpers clear temporary key/plaintext buffers. No key vault is read.

## API and bounded format

`initialize({directory,scope,password,legacy})` creates a fresh store with revision 1. Scope is `{sourceSessionId,authorityStoreId,operationId,binding}`.

`open({directory,scope,password,storeId})` checks metadata and authenticates the current record before returning a handle. `read()` returns an authenticated frozen record; `envelope()` exports the sealed snapshot only when no pending stage exists. `advance({trusted,observation})` derives the next journal internally, checks transitions, seals it, then commits. Reads and writes use a single cooperative journal lock, acquired through a recovery guard. Multiple handles serialize through that lock; handles themselves hold no lifetime lease.

Limits per operation: sealed record 512 KiB, sealed stage 3 MiB, metadata 64 KiB, maximum revision 64. Record schema is `Phil.PQ18.SealedJournalRecord.v2`; envelope is `Phil.PQ18.SealedJournal.v2`. A stage contains the complete sealed before/after records inside an authenticated `Phil.PQ18.SealedJournalStage.v2` envelope. Limits are per store; no global disk reservation or session-wide collection quota is implemented. Exhaustion refuses without eviction.

## Commit and recovery

1. Validate/authenticate current data and compute the next journal from a scoped collector observation.
2. Exclusively write/fsync the sealed stage and fsync the directory.
3. Write/fsync the temporary next record and fsync the directory.
4. Rename the next record over the current one and fsync the directory.
5. Unlink the stage and fsync the directory.

Any remaining stage/temp blocks ordinary reads, exports and writes. `reviewRecovery()` authenticates both staged records, checks scope/revision/previous digest and immutable original transaction, compares the actual current record to before/after and validates any temporary bytes. `recover({id,confirmation})` requires `RECOVER-SEALED-JOURNAL <exact-stage-hash>` and rolls forward only. Torn or inconsistent stages are preserved/refused.

A process exit can leave `journal.lock`. `reviewLock()` hashes current data and classifies the exact recognized owner/purpose. `quarantineLock` requires `QUARANTINE-SEALED-JOURNAL <review-id>`, freshly verifies the review under the recovery guard, and preserves the stopped-owner lock bytes and manifest. Live/unknown/foreign owners are not cleared. Archives are capped at 32 files of at most 64 KiB each; no eviction.

A crash during initialization, guard publication or quarantine itself may leave an unavailable store requiring further reviewed recovery design. There is no stale recovery-guard takeover or torn-stage abandonment path here. Power loss and reboot ordering have not been validated. Do not equate four child-exit cases with complete crash safety.

## Scanner boundary

The scanner accepts sealed snapshots only in the separate registered snapshot directory described in JOURNAL-REGISTRATION.md. Legacy `journal/` remains old-format only. It resolves the authoritative store through the source registration, authenticates the current record, requires snapshot equality and rechecks the store before returning. This refuses rollback of an exported snapshot while the store remains current. Whole-store/source rollback is still outside the guarantee.

No live adoption/export transaction is wired; tests explicitly write snapshots to disposable source extensions. Unknown pending state still blocks real ready plans. Unchanged observations now write nothing and consume no revision, including at the cap.

## Validation

36 sealed-store checks cover wrong password and scope, altered ciphertext, unknown/unsealed formats, scoped updates, retained inclusion, scanner authentication, controlled interruption at four durable boundaries, invalid authenticated transitions, torn stages, revision/size limits, live/unknown lock refusal and absence of execution APIs. Some tests construct authenticated malformed fixtures to exercise validation; they do not imply a real writer produces them.

Four separate child-process exits cover after-stage, after-temp, after-record and after-stage-removal boundaries. Each preserves the stopped-owner lock evidence and ends with an authenticated revision-2 inclusion after explicit recovery where required. These do not cover physical power loss, real reboot, live RPC or interrupted recovery itself.

## Review 09 identity binding

Initialization generates a random 256-bit store ID. Authenticated v2 metadata, records and transition stages carry that ID; source registration pins it and the scanner requires it on every open. Omitting the expected ID is reserved for initial registration bootstrap. Old unbound formats are refused without migration. Metadata bytes are rechecked on handle use.

This rejects an ordinarily initialized replacement store at the registered path, even with a matching replacement snapshot. It does not stop a password holder from constructing ciphertext under the old ID, coordinated registry/store/snapshot replacement, or rollback of the complete original store. There is no external monotonic witness. Metadata authentication adds one scrypt run per open: the scanner now performs six per registered operation per scan, twelve for two scans. This is a code-path count, not a throughput benchmark; optimization remains open.

Thirteen additional store-identity/scanner checks cover fresh-store replacement, store-only rollback, missing/extra evidence, pending stages and changes between reads. See SNAPSHOT-EXPORT-DESIGN.md for the proposed export contract; no source export writer is implemented.

Review 10 follow-up: snapshot classification now authenticates both inputs and distinguishes revision ordering before refusing non-current data. The successful registered-operation scan now costs eight KDF runs, sixteen for two scans; the earlier six/twelve count describes the preceding checkpoint. No performance optimization or benchmark claim.
