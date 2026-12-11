# Proposed v3 sealed journal ancestry — review only

December 11, 2026. No format change, migration or export writer is implemented. The current v2 classifier still reports a lower authenticated revision as `export_pending` without proving ancestry; the new test records that limitation.

## Authenticated history

Propose new v3 metadata, record, stage and registration schemas, with no v1/v2 migration or fallback. A new store still starts only from never-observed legacy input and receives a fresh random ID. Keep the revision cap at 64. Each sealed record carries `ancestorEnvelopeHashes`, an ordered array of exactly `revision - 1` lowercase 64-hex digests. Revision 1 requires an empty array and null previousHash. At revision r > 1, previousHash equals the final array entry.

Hash the complete sealed envelope using the store's existing JSON serialization digest convention, explicitly versioned and tested. The hashes refer to envelopes, not plaintext records. Authentication covers the entire array. No duplicates, holes, reordering, truncation or extra entries are permitted. The maximum array is 63 digests; existing record/stage byte caps still apply.

A transition from r to r+1 must preserve the old array exactly and append the digest of the old envelope. Scope, random store identity and original transaction remain immutable. Retained inclusion cannot disappear. Stage authentication and recovery must check the same transition before every durable commit/recovery point. No public API accepts caller-supplied ancestry. Initialization, collector-derived advance and reviewed recovery are the only proposed writers.

## Classifier semantics

Authenticate both records under the pinned v3 ID and validate array structure before comparing them.

- Equal revision: only exact envelope equality is `current`; other valid same-revision records are `snapshot_diverged`.
- Lower snapshot revision s: require its envelope digest at current.ancestorEnvelopeHashes[s-1], and require the snapshot's own history to equal the current history prefix of length s-1. Only then report `export_pending`; otherwise `snapshot_diverged`.
- Higher snapshot revision: report `snapshot_ahead` only if the snapshot history contains the current envelope at the corresponding index with a matching prefix; otherwise `snapshot_diverged`.
- Missing and foreign/invalid retain their current meanings. Invalid ancestry shape/authentication is invalid, not divergence.

Only `current` remains usable by the scanner. Divergence and ahead states must preserve both records and prohibit export overwrite. Even ancestry-matching export_pending is diagnostic; a future writer still needs explicit review, locks, registration checks, quotas and interruption recovery. No inferred permission to execute transactions.

## Limits and review gates

A password holder can forge a consistent history, and a coordinated rollback can restore matching old records. This local history is not independent attestation, consensus finality or an external monotonic witness. It can detect an ordinary forked copied store when the conflicting snapshot survives; it cannot detect history that has been removed everywhere.

Before implementation, independently review serialization, array limits, transition/recovery invariants and classification. Required future tests: 1/64 revision boundaries, genuine ancestor, forked older/current/newer records, invalid prefix/order/length/digest, attempted history removal at each staged commit point and recovery, v2 refusal, wrong scope/ID, unchanged observation no-op, and scanner refusal of all non-current states. No writer is authorized by this proposal alone.
