# Evidence-boundary review and disconnected persistence decision

Codex review, December 10, 2026. Self-review of the new implementation, not an independent audit. Claude has not reviewed this extension.

## Findings and changes

1. **Aggregate snapshot binding omitted signer state and query scope.** The previous `snapshotFingerprint` covered coordinator file fingerprints only. Although signer fingerprints were returned separately, relying on that single aggregate token would miss signer-only changes. It now includes session ID, requested epoch/nonce, coordinator files and complete public signer summaries. Tests cover query-scope changes, signer-only revisions and stable fingerprints across repeated unchanged reads.
2. **Offline service instances are not live capabilities.** Each evidence scan releases its temporary service lock before returning. The plan store therefore establishes its own lifetime lock instance. Reopening the store changes the instance and invalidates ready plans. This is a disconnected store session, not the source wallet's online service session. Future integration must bind and check the actual execution session separately.
3. **Snapshot equality is not a fresh query.** The persistence API compares a supplied current context against the reviewed context. It has no RPC or signer-query callbacks and cannot certify that the caller refreshed those values. Its `executable:false` results must not be used as authority. A future action gate must collect and validate live evidence while maintaining the required lock/trust boundaries.
4. **Journal fingerprint was internal only.** Relevant attempt summaries now expose the hash of the inspected journal bytes, so a plan context can bind that exact revision rather than the transaction hash alone.
5. **File checks used pre-open ownership/permissions.** The read helper now also checks the opened descriptor's owner and private mode. This does not extend support to hostile same-user mutation or shared filesystems.

## Remaining boundaries

- The public enrollment/session binding is trusted caller input. Reading it blindly from the same directory is not independent authentication.
- The current signer format encrypts intent metadata together with secret material. The reader decrypts locally, returns no secrets, and clears available buffers/references; JavaScript string erasure is not guaranteed.
- `coordinatorComplete` means local inventory coverage, not proof of all historically published signatures. Signer-only cancellation, prepared cancellation and pruned history remain separate checks.
- Structural journal validation verifies the outer relay transaction and encrypted intent agreement, not the embedded SLH-DSA quorum. A valid old signature is not continuing permission to resend.
- Proofs are consistent with supplied local headers; pending-pool absence, consensus ancestry/finality and coherent rollback resistance are not established.
- Evidence reads temporarily write lock artifacts. A stopped/ambiguous lock is refused, not automatically removed.

## Persistence scope chosen

Create a new, private, separate `Phil.PQ18.Session.v1` directory with kind `disconnected-plan-store`. Do not convert or rewrite an existing wallet session. Earlier entry points reject this schema. The directory contains only public binding/hash metadata, an indexed bounded record set and transient staged writes. No key vault, raw transactions, signatures or arbitrary payload fields are accepted.

Prepare, explicit replace, inspect, consume-without-execution and reviewed staged recovery are supported. Consuming a plan atomically commits its consumed status and a `consumed_without_execution` attempt record. It never claims that a transaction was submitted. The future pre-send uncertain-attempt transition must be separately implemented and reviewed; this prototype is deliberately not a ready-made execution authorization API.

An interrupted multi-file write is recoverable when the complete staged transaction and either the prior or next record/index are intact. Ordinary operations stop until exact-hash reviewed recovery rolls it forward. Torn/unverifiable staging, unrelated file changes or ambiguous locks remain blockers. No automatic rollback or evidence deletion is used to regain availability.

## Review conclusion

Proceed with disconnected storage testing, keeping signing, broadcasting, source-wallet migration and unlock optimization out of scope. Do not close F02-06. The next review should cover the plan store and its staged-commit protocol before adding any bridge to the account-wide action gate.
