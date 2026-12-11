# Disconnected inclusion-retaining journal

December 11, 2026. Pure format/transition experiment, not a source-wallet migration or durable journal writer. Signing and broadcasting remain disconnected.

## Format and invariants

`Phil.PQ18.ObservationJournal.v1` retains the original signed outer transaction, original request/digest and public binding. It adds `lastInclusion` and `executable:false`. The record is bounded at 2 MiB and rejects extra fields.

`lastInclusion` is either null or `{number,hash,transactionHash,outcome}`. Its transaction hash must equal the original journal hash. Its outcome is checked success, asset failure or outer revert. Confirmed states require a matching current receipt and outcome; reorg/uncertainty require a retained last inclusion, `observed:true` and no current receipt. An unobserved record has neither current nor historical inclusion and must be submission-unknown or submitted. This prevents a confirmed/reorged state from masquerading as never observed in the new format.

Only the latest checked inclusion is retained. Re-inclusion replaces it after checking the same original transaction at the new block; this is not a complete archive of all forks/inclusions. All saved fields are local assertions with structural consistency checks, not cryptographic authentication of mutable local storage.

## Pure API

- `begin(legacy,binding)` returns a new frozen record only for an unobserved submitted/submission-unknown legacy record with no receipt. Legacy observed/reorged/confirmed history cannot be recovered this way, including a legacy receipt that lacks a transaction binding. It does not write or migrate a file.
- `validate(record,binding)` checks shape, bounds, signed outer transaction and historical/current-state consistency. It does not verify inner SLH signatures or chain finality.
- `advance(record,{trusted,observation})` returns a new frozen record from a successful observation made by the actual local collector for exactly the trusted scope, original operation and previous inclusion. The collector retains this scope in a private WeakMap. Arbitrary objects, deserialized observations, wrong transactions and missing historical scope are refused. This is a process-local provenance check, not a sandbox against hostile same-process code.

Inclusion results set the current receipt and retained inclusion. Missing receipt with a still-canonical old block becomes `observation_uncertain`; a changed canonical block becomes `reorged`. If the head is below the retained inclusion, the journal records uncertainty rather than asserting orphaning. In each case the retained inclusion remains. The collector's existing F4 label is unchanged; this journal layer handles the head-behind distinction locally.

Provider headers/canonicality are still trusted, with MPT checks for state. The retained inclusion is an observation under that trust model, not Ethereum consensus finality.

## Scanner/assembler integration — disabled pending authenticated storage

Review 07 found that the process-local collector check does not survive serialization. A self-consistent disk record has no authenticated writer origin. The scanner therefore now refuses every unsealed `Phil.PQ18.ObservationJournal.v1` record, including never-observed records, before using its inclusion or making any decision. The pure format/transition API remains available only for isolated research. The subsequent sealed-store extension accepts only an authenticated, correctly scoped envelope; see SEALED-JOURNAL-STORE.md. Unsealed records remain refused.

Earlier saved-fixture acceptance has been replaced by refusal tests. Adoption requires a session-key-authenticated, versioned store and reviewed durable writer/recovery path. A seal would establish integrity under the session key, not independent proof of chain truth or protection from a party possessing that key.

Legacy selected journals indicating previous observation by state, observed flag or receipt are conservatively marked unavailable for inclusion purposes. In particular, `confirmed_local`, `confirmed_failed_local`, `reverted_local` or `reorged` with `observed:false,receipt:null` cannot be treated as never included. Legacy receipts are not promoted into the new transaction-bound evidence. This tightens legacy assessment; it does not modify old journals.

## Validation and limitations

32 inclusion checks exercise first observation, missing receipt, reorg, repeat observation, head behind, re-inclusion, JSON round trip, wrong-scope observations, inconsistent new-format fields, legacy false-observed states, asset failure and outer revert. Fixture journals are serialized and refused by the actual scanner/assembler; pure transitions still use synthetic MPT provider data. No real provider, real wallet, SLH signing, network transaction, power loss or reboot is tested.

R6-2 is addressed only for the new disconnected model and read path. Existing live writers still erase receipts and cannot read/write this new schema; they were not modified. Do not put new-format journals in an active legacy wallet. Lost historical data is not reconstructed. Durable persistence, interrupted-write recovery, a versioned source-session format and explicit adoption/migration policy still need design and review before use beyond disposable fixtures. R6-4's inconsistent legacy selected-state case is refused, and the new format enforces state/receipt consistency. Other connection blockers remain open.
