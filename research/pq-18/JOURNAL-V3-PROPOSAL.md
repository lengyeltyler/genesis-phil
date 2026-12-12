# Proposed v3 sealed journal ancestry — review only

December 11, 2026. No format change, migration or export writer is implemented. The current v2 classifier still reports a lower authenticated revision as `export_pending` without proving ancestry; the new test records that limitation.

## Authenticated history

Propose new v3 metadata, record, stage and registration schemas, with no v1/v2 migration or fallback. A new store still starts only from never-observed legacy input and receives a fresh random ID. Keep the revision cap at 64. Each sealed record carries `ancestorEnvelopeHashes`, an ordered array of exactly `revision - 1` lowercase 64-hex digests. Revision 1 requires an empty array and null previousHash. At revision r > 1, previousHash equals the final array entry.

Define the v3 digest as SHA-256 of the exact complete bytes stored in record.json (including any whitespace or final newline), encoded as lowercase hexadecimal. Read a bounded byte buffer once, hash that buffer before parsing, then authenticate and validate the parsed envelope. Never reconstruct bytes with JSON.stringify for comparison or hashing. The hashes refer to stored envelopes, not plaintext records. Authentication covers the entire array. No duplicates, holes, reordering, truncation or extra entries are permitted. The maximum array is 63 digests; existing record/stage byte caps still apply.

A transition from r to r+1 must preserve the old array exactly and append the digest of the old envelope. Scope, random store identity and original transaction remain immutable. Retained inclusion cannot disappear. Stage authentication and recovery must check the same transition before every durable commit/recovery point. No public API accepts caller-supplied ancestry. Initialization, collector-derived advance and reviewed recovery are the only proposed writers.

## Classifier semantics

Authenticate both records under the pinned v3 ID and validate array structure before comparing them.

- Equal revision: only exact stored-byte equality is `current`; other valid same-revision records are `snapshot_diverged`.
- Lower snapshot revision s: require its envelope digest at current.ancestorEnvelopeHashes[s-1], and require the snapshot's own history to equal the current history prefix of length s-1. Only then report `export_pending`; otherwise `snapshot_diverged`.
- Higher snapshot revision: report `snapshot_ahead` only if the snapshot history contains the current envelope at the corresponding index with a matching prefix; otherwise `snapshot_diverged`.
- Missing and foreign/invalid retain their current meanings. Invalid ancestry shape/authentication is invalid, not divergence.

Only `current` remains usable by the scanner. Divergence and ahead states must preserve both records and prohibit export overwrite. Even ancestry-matching export_pending is diagnostic; a future writer still needs explicit review, locks, registration checks, quotas and interruption recovery. No inferred permission to execute transactions.

## Limits and review gates

A password holder can forge a consistent history, and a coordinated rollback can restore matching old records. This local history is not independent attestation, consensus finality or an external monotonic witness. It can detect an ordinary forked copied store when the conflicting snapshot survives; it cannot detect history that has been removed everywhere.

Before implementation, independently review serialization, array limits, transition/recovery invariants and classification. Required future tests: 1/64 revision boundaries, genuine ancestor, forked older/current/newer records, invalid prefix/order/length/digest, attempted history removal at each staged commit point and recovery, v2 refusal, wrong scope/ID, unchanged observation no-op, and scanner refusal of all non-current states. No writer is authorized by this proposal alone.

## Exact bytes, stages and re-sealing — review 12 amendment

The future writer must serialize a newly sealed record exactly once, keep that immutable byte buffer, and use those same bytes for hashing, staging, record installation and snapshot export. The stage must carry the complete before/after record bytes as canonical base64 strings, validate strict round-trip decoding and decoded size limits, and preserve them without parsing/re-serialization during recovery. Account for base64 expansion in the existing stage cap. Snapshot classification receives raw bounded bytes, not merely parsed objects. Metadata, registration and stage schemas must explicitly identify this exact-byte digest version.

Whitespace or key-order changes are byte changes, even if the JSON means the same thing. Required future vectors must include different property order, whitespace and trailing newline, plus stage byte round-trip and crash recovery installing identical bytes. These vectors are implementation prerequisites; none is claimed as executed here.

Re-sealing an existing revision is forbidden. A no-op observation must return the existing stored bytes. The proposed first v3 implementation does not support password change, key rotation, administrative re-encryption or reseal-only revisions. Any later support requires a separately reviewed new-revision transition that appends the old exact-byte digest and updates snapshots through the reviewed export protocol; it must never silently replace ciphertext at an existing revision. Retain the current revision cap and refusal at exhaustion.

An export-enabled source must have a new, explicit source metadata schema that legacy PQ-16/PQ-17 readers reject. Before such a format is implemented, test rejection through every old unlock/recovery entry point; low-level guard tools may not read that schema, so a version label alone is insufficient. Single-purpose recovery dispatch and format gating require a new reviewed baseline rather than editing pinned PQ-17 modules in place. No export-enabled source format or routing is implemented by this amendment.

## Strict base64 contract — review 13 amendment

The standalone exact-bytes.cjs helper is now implemented for review, with exact-bytes-vectors.json and exact-bytes-tests.cjs. It is not imported by the store, scanner or classifier, and implements no journal format.

Accept only standard ASCII base64 alphabet A–Z, a–z, 0–9, + and /, in complete four-character groups, optionally ending with two alphabet characters and == or three and =. Require full-string matching: no whitespace, trailing newline, URL-safe alphabet, extra padding, missing required padding or trailing data. Before decoding, bound encoded length to 4 × ceil(maxDecodedBytes / 3). Decode, require byte-for-byte equality with re-encoding to standard base64 (including canonical zero pad bits), then require the decoded length not exceed the limit. Node's decoder alone is insufficient.

The helper defaults to and caps limits at 512 KiB; APIs require Buffer inputs for digest/encode and a string for decode. Empty bytes are valid at primitive level only; future journal parsing must still reject an empty envelope. It never parses or re-serializes JSON. Digest vectors use independently generated Python SHA-256/base64 expectations, covering key order, whitespace, newlines and binary bytes. Stage integration, ancestry and crash byte-preservation tests remain future work.

## Review 14 experiment — isolated codec only

journal-v3-codec.cjs exercises the proposed sealed record in memory. The runtime still uses v2. The experiment reuses PQ-16 seal/unseal with its existing shared AAD and authenticates the inner v3 schema, full scope, pinned store ID, ancestry and journal. The caller provides a trusted lab context. No metadata, registration, stage, source format or recovery route is defined here.

Only begin from never-observed input and advance from collector evidence can construct envelopes. Each new outer envelope is serialized once. The byte image is captured before parsing and never exposed by reference. Literal outer field names and values permit whitespace and key reordering but refuse escaped aliases and duplicate fields. Comparison hashes the entire byte image. A snapshot is missing only for explicit null after current authentication.

checkTransition verifies an adjacent pair. classify is diagnostic only. An adjacent unchanged journal under a new revision diverges, while a journal can recur after intervening changes. A surviving inclusion cannot disappear. Invalid shape or authentication yields foreign_or_invalid. Two endpoints can establish a matching prefix and indexed digest but cannot verify the contents or order of absent intermediate envelopes independently. A forged consistent history remains possible for a password holder.

The executable vectors use fresh random encryption, an independently computed digest at each of 63 links and test-only malformed records. They publish no wallet material. Future work must test strict stage bytes and actual interrupted recovery, account for encryption expansion, review the encryption domain, and establish legacy rejection and recovery routing before adoption.

## Review 15 decisions before the stage experiment

1. Choose separate authenticated domains now. For trusted JSON scope, recursively sort object keys in ascending UTF-16 code-unit order (JavaScript default string order), preserve array order and use compact JSON primitives. Hash its UTF-8 encoding with SHA-256. AES-256-GCM additional authenticated data is the compact UTF-8 JSON array ["Phil.PQ18.Encrypted.v3", outerSchema, scopeHashHex, storeId]. The expected schema is fixed by the calling codec, either Phil.PQ18.SealedJournal.v3 or Phil.PQ18.SealedJournalStage.v3. Use fresh 16-byte salt and 12-byte IV, scrypt N=32768, r=8, p=1 with 32-byte output, 16-byte tag and lowercase hex. No fallback to shared PQ-16 AAD or the previous disposable codec. The pinned implementation and runtime v2 remain untouched.
2. Keep the 512 KiB record wire cap R. For compact outer JSON let H(type) be the byte length with fixed-width salt, IV and tag and empty ciphertext. Record plaintext is limited to floor((R - H(record))/2) bytes including scope, journal and ancestry, even when the standalone journal validator accepts 2 MiB. A journal stage plaintext is compact JSON with exactly before and after in that order, each canonical base64 of an entire nonempty envelope. Its capacity P is the empty two-field JSON length plus 2 × 4 × ceil(R/3). The wire limit is H(stage) + 2P, required to fit 3 MiB. Scope and identity are bound through external AAD. Additional stage fields would require a new calculation and review.
3. Require the exact current parent and one adjacent checkTransition on decoded bytes. No stage can skip revisions. Classification over a longer gap indicates endpoint consistency only. A surviving matching pair cannot establish missing intermediate evidence. This experiment has no installation, replay, recovery or export authority.

## Review 16 experiment — interrupted installation assessment

The diagnostic function `assessInstall(stageBytes, currentBytes, context)` uses the same trusted context as the stage codec. Authenticate the bounded stage, strictly decode both images and verify the full adjacent transition, including both record authentications, before comparing the observed bytes. The first matching row determines the result.

| Condition | Diagnostic label |
|---|---|
| Stage cannot be validated under the supplied context, including authentication, framing, image or transition failure | `invalid_stage` |
| Current bytes exactly match the validated before image | `roll_forward_eligible` |
| Current bytes exactly match the validated after image | `already_installed_clear_stage` |
| Otherwise, including missing, unreadable, oversized, forked or later current data | `foreign_preserve` |

An unreadable current record is represented by absence of bytes. A failed stage check takes precedence even if no current bytes exist. The classifier does not authenticate an unrelated current record or infer why it differs. A later genuine revision preserves the stale stage. No equal revision, parsed JSON equivalence or longer-gap prefix match can substitute for exact bytes.

All results are strings only. Preserve every input. No label permits replay, deletion or clearing a file. A future recovery review must also account for temporary files, authority, locks and changes since inspection. Ordinary decode continues to require the before image. Session key derivation and per-type subkeys remain a separate format decision before adoption.

## Review 17 experiment — temporary image consistency

Use `assessWithTemp(stageBytes, currentBytes, tempBytes, context)` for the in-memory triple. The older `assessInstall` string API considers no temporary file and cannot establish its absence. Both require bounded Node Buffers for exact matches. Null current means missing. Other non-Buffer current values, including typed arrays, cannot match. Only explicit null temp means confirmed absence. Undefined, a failed read, a zero-length file or non-Buffer bytes must never be passed as confirmed absence.

A stage must authenticate, decode strictly and pass the complete adjacent transition first. Otherwise the label is invalid_stage and both relations are unchecked. For a valid stage, the following matrix uses exact byte equality.

| Current | Temp absent | Temp equals child | Torn or other temp |
|---|---|---|---|
| Parent | Roll forward eligible | Roll forward eligible | Preserve |
| Child | Already installed | Already installed | Preserve |
| Anything else | Preserve | Preserve | Preserve |

The existing v2 sequence writes the stage, writes the child temp, renames it and clears the stage. Recovery can reach finish after rename and recreate the missing temp before another rename. A second interruption there leaves two child copies. This is a consistent observation. The installed label alone cannot authorize clearing either file or leaving an orphaned temp.

The frozen result has three string fields. `label` retains the four review 16 values. `tempRelation` reports absent, after or inconsistent for valid stages. `currentRelation` reports before, after, missing, unreadable or a diagnostic comparison against the child. A verified adjacent descendant satisfies the same transition checks as checkTransition. A longer gap can only show endpoint consistency in either direction. Failed adjacent checks cannot fall back to endpoint consistency. Divergence and authentication failure are distinct. No relation changes the label or proves that an installation occurred. The comparison can require two more scrypt derivations. No temporary bytes are decrypted independently.

All observations are momentary. Any future action requires fresh locked inspection, including identity, registration, exact bytes and the full artifact inventory. No disk access, cleanup, replay, stage supersession or recovery authorization follows from this model.

## Review 18 experiment — stale evidence detection

A relation describes structure. It cannot identify an envelope. Two distinct sealings of the same next revision can both prove the same adjacent relationship to a child. Only exact bytes distinguish these observations.

`snapshotEvidence(stage, current, temp, context)` privately copies bounded Node Buffers and uses those images for both validation and hashing. The frozen result holds label, currentRelation, tempRelation and a frozen digests object. Its stage, current and temp fields are lowercase SHA-256 of exact input bytes. The before and after fields hash the exact decoded records from the authenticated, transition-checked stage. No JSON reconstruction participates in a digest. The stage uses its own 2,796,479-byte bound. Each other image is bounded at 524,288 bytes.

Only explicit null represents confirmed absence. Empty bytes are present and have a digest. Missing or invalid stages give invalid_stage with null before and after digests because no pair was verified. Oversized or unsupported observations cannot form a snapshot. A future reader may map confirmed ENOENT to null only after checking the expected location. Permission, type, I/O and other read failures must never map to absence.

`recheck(review, stage, current, temp, context)` derives a new observation and returns frozen status and changed fields. For comparable evidence it lists changed digests in stage, current, temp, before, after order followed by changed label and relations. Unsupported or oversized inputs short-circuit as stale with the unavailable input names. Identical validation failures still return stale with invalid_stage. Unchanged requires a verified pair and equality of all five digests and all three diagnostics. It can describe a repeated preserve outcome.

This assumes a trusted in-memory review. It does not authenticate a supplied review, authorize recovery, detect a change restored between observations, prove elapsed freshness or prevent whole-store rollback. A future actor must independently review source identity, registrations, locks and inventory and re-observe under those locks. No filesystem or execution path consumes the result.

## Review 19 experiment — private session and context identity

Each snapshot now includes a public contextDigest. Compute scopeHash as lowercase SHA-256 of UTF-8 canonical scope JSON, using the same recursive UTF-16 key ordering as the envelope. Hash the UTF-8 canonical JSON of the following six fields with SHA-256 and encode as lowercase hex.

| Field | Value |
|---|---|
| domain | Phil.PQ18.Encrypted.v3 |
| envelope | Phil.PQ18.SealedJournal.v3 |
| record | Phil.PQ18.SealedJournalRecord.v3 |
| scopeHash | Canonical scope digest |
| stage | Phil.PQ18.SealedJournalStage.v3 |
| storeId | Trusted pinned store identity |

No password or derived key participates. Recheck lists contextDigest first when it differs or cannot be computed. Password-only changes fail stage authentication. The five byte digests and three diagnostic fields still have to agree. This addition changes no record bytes or authenticated encryption format.

The trusted synchronous observation callback passed to `openReviewSession(observe)` supplies exactly stage, current, temp and context. It must return fresh raw evidence from the same source on each call. Opening calls it once and holds a frozen review privately. The frozen handle exposes only `decide()`. The first attempt consumes the observation source before calling it again. It returns the original diagnostic label only on unchanged evidence. A supplied argument, unavailable second read, changed evidence, repeated invalid stage or repeated attempt gives stale. Invalid opening inputs can refuse construction. No outside review can set or replace the held snapshot.

The lower-level recheck remains a value comparison on trusted data. A matching copy can compare equal there. It is unsuitable as a recovery authorization interface. The session cannot guarantee its observer is honest, that another observer is excluded or that evidence was unchanged between reads. A change restored before decision is invisible. No actual lock, elapsed-time assurance, confirmation, file installation, replay or cleanup is implemented.

### Before any real recovery procedure

Verify source authority, registration, metadata and store identity under source guard and service locks followed by store guard and journal locks. Require continuous exclusion across observation, decision and action and fresh inspection immediately before durable changes. Enforce complete bounded inventories, unknown-artifact refusal, safe reads and exact hashes including the exported snapshot and its classification. Route stopped-owner evidence through one reviewed dispatcher. Require explicit confirmation bound to the entire reviewed evidence. Test interrupted recovery and directory synchronization at each durable boundary. Reboot and physical power-loss evidence remain separate gates.
