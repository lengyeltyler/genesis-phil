# Review 05: next disconnected assembler boundary

Status: disconnected assembler implemented in `plan-assembler.cjs`. The derivation/recollection boundary is tested; independent review is pending. No execution bridge exists. The actual collector always reports unknown pending state, so real ready/consume success remains unsupported. F1 is not closed as a connection-readiness finding.

## Required derivation

The generic plan store validates persistence, shapes and equality. Its public `prepare`/`consume` inputs are caller assertions and must never become an execution authority. A future assembler must own the evidence acquisition and decision path; accepting a frozen arbitrary object or a callback returning caller-supplied fingerprints does not establish provenance.

1. Accept a trusted public session binding, operation ID, scoped credentials, read-only provider and trusted clock. Select the original operation and journal from the authenticated scan, not from a caller's supplied action, digest, context or fingerprint. Do not persist credentials or raw transaction bytes in the plan store.
2. Extend the evidence result to include the selected operation's authenticated, normalized request and journal binding. Current `matches`/`attempts` summaries do not expose enough information to derive the model input. Bind scope to session, account, chain/genesis, profile/configuration, operation ID, original transaction and signer checkpoints. Structural journal validation still does not verify embedded SLH-DSA signatures.
3. Collect chain observations using that exact binding, operation and the checkpoints returned by the scan. Bind the observation result to those inputs; a module-local provenance brand alone does not prevent combining observations from different operations or sessions. Re-check offline evidence after asynchronous collection and refuse changed snapshots. This is still a cooperative snapshot, not an execution lease.
4. Derive model inputs and action internally. The current collector always returns `pendingRelay:unknown`; do not replace it with a caller assertion of `clear_local`. No verified account-wide relay predecessor policy exists yet. Preserve those unknowns and return a blocked/wait recommendation without creating a ready plan. Fixture-only positive cases must be clearly separate from the real acquisition path.
5. Only a supported model recommendation may create a disconnected plan. On consumption, acquire evidence again, collect again and run the model again. Require the same scoped context AND action, current clock checks and the store's one-use confirmation. A changed head or signer snapshot requires a new review/plan. Store-session identity is not a source-wallet service lease.
6. Return only `executable:false` and `consumed_without_execution`. No callbacks that sign, send, mine or mutate source-wallet data. The raw store remains a low-level assertion store; never treat its records as proof that an assembler was used.

## Required tests before claiming F1 addressed

Use throwaway fixtures to check operation/session mixing, changed authenticated journal or intent, changed signer revision/checkpoint, stale head, differing action on recollection, unknown pending pool, missing signing-slot evidence and account-wide relay uncertainty. Show that consumers cannot supply fingerprints/action or replace the internal collector with fabricated successful results. Verify no plan is persisted for a blocked decision. Re-derivation must actually run on every consume; comparing two caller-provided objects is insufficient.

## Sequencing

F2 attempt preservation was implemented first and tested independently. Scoped read-only derivation is now implemented, preserving blocked outcomes where evidence is unavailable. Pending-pool support, authority validation, F02-06, real reboot/power-loss evidence and independent review remain prerequisites for any future transaction connection. F3 torn-stage availability, F4 head-behind classification and F5 exact revocation retry remain separate open patches. Unlock optimization stays deferred.


## Implemented API and scope

`open({storeDirectory,directory,password,binding,signerPasswords,rpc,clock})` captures the trusted source binding, credentials, read-only RPC adapter and clock, and exclusively opens a matching v2 plan store. These are trusted deployment inputs, not proof of external custody or provider honesty. Public methods accept only:

- `inspect({operationId})`: select an authenticated operation/journal, query signer stores, collect chain evidence, scan again and derive a decision/context.
- `prepare({operationId,replacePlanId?})`: run the same derivation and persist only a supported review recommendation.
- `consume({operationId,planId,confirmation})`: repeat both scans, collection and decision; require an ID issued by this assembler instance, the same context AND action, then invoke one-use no-execution consumption.
- `close()`: release the store lease; it refuses while an acquisition is running.

No action, fingerprints, currentContext, snapshot, decision or collector override is accepted by these methods. Concurrent calls are refused. The generic plan store remains a low-level assertion store; its records are not assembler authority. The in-memory issued-ID set does not survive restart, and restored/external generic-store plans cannot be consumed by this assembler. Same-process hostile code can replace Node modules; this interface is not a sandbox against that threat.

The scanner's optional `operationId` derives epoch/nonce from the authenticated selected operation under its existing guard/service locks. It validates the corresponding journal, decodes original signing slots, computes the configuration and exposes a selected public request/calldata summary for internal observation. This summary contains public signature calldata; the assembler returns neither that calldata nor passwords, secret keys or raw transactions. Snapshot fingerprints now also bind selection scope.

Two scans bracket the asynchronous chain collection. Differing fingerprints or selected data refuse the result. This is a cooperative snapshot comparison, not atomic custody, rollback protection or an active source-wallet execution lease. The original provider-trusted ancestry and unverified inner SLH signature limitations remain.

Slots involving unqueried slot 1 are refused by the assembler. A journal that says it previously observed inclusion but has lost that inclusion record is also refused. Lower relay nonces are conservatively treated as unresolved if the observed relay nonce is below the selected transaction nonce; this does not close the account-wide dependency gate. All model outputs, including provisional release recommendations, remain informational.

## Validation distinction

`assembler-tests.cjs`: 24 checks using the actual scanner, collector, decision and assembler over disposable encrypted records and a synthetic provider with real MPT proofs. Pending state remains unknown; no ready plan is created.

`assembler-flow-tests.cjs`: 14 unit checks use a private test-only module load with acquisition dependencies replaced by stand-ins and explicitly fabricated `clear_local` pending state. They exercise action/context rechecking, one-use consumption, rejection of external/previous-instance plans, expiry, replacement and retained attempts through real plan-store persistence. They do not validate a pending-pool observer or make real ready-flow claims. There is no such injection hook in the exported assembler API.

The 33 existing evidence checks and 60 observation/model checks also pass after the scanner extension and fixture update. Signing, broadcasting, live RPC, physical power loss and real reboot were not exercised.


## Review 06 authority requirement

Opening now requires an explicitly registered source/store marker. The assembler checks it at open and around acquisition, and supplies expected store identity/path to each scanner invocation. Marker bytes enter both snapshot fingerprints. Read-only scans never create a marker. Setup is separate and was exercised only in disposable fixtures; it writes public source metadata. See PLAN-AUTHORITY.md for scope, registration interruption limits and why this is not a global registry or execution lease. The real reorg journal loses its receipt and remains blocked (R6-2).
