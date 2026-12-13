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

## Review 20 experiment — single-operation evidence bundle

`journal-v3-bundle.cjs` introduces a separate `Phil.PQ18.ReviewBundle.v1` research boundary. The v3 envelope, authenticated data, stage format and earlier callback experiments are unchanged. This is an in-memory model with synthetic file observations. It has no filesystem reader, live owner check, recovery writer or action API.

### Input and identity

`createModel(roots, state)` takes three distinct pinned, single-component virtual absolute paths (source, authority, store) and a mutable in-memory state with exactly context and inventory. The context contains scope, storeId and password. The public scope must be a bounded plain JSON tree before the bundle calls either v3 fingerprinting or authenticated decryption. The model rejects exotic prototypes, proxies, accessor or hidden properties, symbols, undefined, sparse arrays, cycles, non-finite numbers, negative zero and malformed Unicode. Depth is limited to 64, with a 512 KiB traversal budget and canonical encoding cap. Existing v3 callers do not acquire that restriction implicitly.

The complete modeled inventory is a flat list of 13 named observations for one operation. Directory prefixes are virtual namespaces. Additional operations, archives, setup artifacts and extra files refuse. Each expected name appears exactly once. Enumeration order has no significance.

| Virtual entries | Required evidence |
|---|---|
| source/metadata.json | PQ-16 session schema, matching session ID and trusted binding |
| source/pq18-plan-authority.json and authority/metadata.json | Plan authority v1 and disconnected plan session v2 matching source, pinned paths and authority store ID |
| source/pq18-journal-registry/&lt;operation&gt;.json | Registration v2 identity, pinned journal path, operation and registered store ID matching context |
| store/metadata.json | Synthetic Phil.PQ18.ModelStore.v1 fixture binding operation, source, authority and journal store IDs |
| source/recovery.guard, source/service.lock, store/recovery.guard, store/journal.lock | Four distinct PQ-17-shaped owners in that logical lock order, with one process identity and model-only purpose pq18-review-model |
| store/transaction.staging, store/record.json, store/record.json.staging | Exact stage, current and temporary observations |
| source/pq18-journal-snapshots/&lt;operation&gt;.json | Exact exported image and v3 classification against current |

The v2 registration shape is used only to exercise identity matching. It does not enable v3 adoption or fallback. The source and owner checks establish structural consistency only. Trusted enrollment, owner liveness, directory placement and authority provenance require separate validation.

Each row contains name, type and value. Regular rows carry a Node Buffer. The model derives byte length and SHA-256 from private copies. Metadata and owner fixtures use compact UTF-8 JSON with at most one final newline. Limits are 4,096 bytes for small metadata and owners, 524,288 for source metadata and record images and 2,796,479 for the stage. An error row with ENOENT means confirmed absence only for current, temp or exported snapshot. Such a row has type absent, zero size and null digest in the review. Empty regular files retain their own digest. Every other error is unavailable. No symlinks, directories, unknown names, duplicate paths, missing observations or supplied digest substitutions are accepted.

### Simulated hold and confirmation

A frozen review contains a frozen bundle and bundleDigest. The digest is lowercase SHA-256 over the canonical UTF-8 JSON of schema, generation, sorted inventory, evidence (including contextDigest, five digests and three diagnostics) and exported snapshot classification. No credentials or file contents appear in the review. Only the exact confirmation string `REVIEW-PQ18 <bundleDigest>` can request a decision.

Calling acquire creates one session per simulated hold. A WeakMap tracks the active token for each source object. Generation numbers increase across this module instance. A second wrapper cannot open a concurrent session over the same object. Release invalidates the old token. An expired handle cannot release its replacement. The first decide attempt consumes the session, checks generation and confirmation, reconstructs the whole bundle, checks generation again and requires digest equality. A successful recheck returns unchanged plus a diagnostic label. Only a current export can retain a positive stage label. Any other snapshot classification forces foreign_preserve. A refusal returns stale and a reason with no label. A valid changed inventory names the first changed path in sorted order. Reasons and the older recheck changed list can be partial when several failures coincide.

The supplied memory state can be cached or cloned. A generation is neither durable nor globally unique across module instances. Changes restored between observations remain invisible. Confirmation tests digest binding only and cannot establish operator consent. Filesystem adoption still requires an internal reader under continuously held real locks, source version gates, complete directory and descriptor checks, generation and owner verification, recovery dispatch, interruption tests and explicit operator confirmation.

## Review 21 follow-up — disposable observation

The simulated bundle now uses `Phil.PQ18.ReviewBundle.v2`. Add nonce to the canonical digest input above. Each acquire samples 16 random bytes encoded as 32 lowercase hex characters and reuses that nonce only during the same hold's recheck. Equal generations and bytes in separate modules therefore yield different confirmations with overwhelming probability. This revision affects the simulated bundle alone. Independent instances can still hold the same source simultaneously. Abandoned handles block their source until release or decision.

### Reader contract

The fixture harness creates a fresh private temporary tree and pins device and inode of its root and five subdirectories before population. Only a handle issued by that harness is accepted. The reader takes a canonical decimal operation ID from 1 through 10000. It shares the model's fixed 13 slots and caps. It never takes a wallet path or calls a session.

1. Require private directories owned by the current user, canonical paths and matching pins. Keep directory descriptors open. Enumerate every namespace against its allowlist before reading. Refuse unknown names, links, nonregular files, multiple links, foreign ownership and oversize files. Only a missing optional entry confirmed by ENOENT counts as absent.
2. Open each listed file read-only, nonblocking and without following the final symlink. Compare descriptor metadata against enumeration. Read exactly the observed size into a fresh Buffer and check EOF. Compare descriptor and path again. A listed file disappearing is unavailable even for optional slots.
3. Repeat enumeration and compare device, inode, size, nanosecond modification and change times, mode, owner and link count. Recheck directories and close descriptors. Any failure yields unavailable without partial rows.
4. Return sorted rows and separate device/inode strings (null for absence). The output containers are frozen. Each Buffer is independent and mutable. Only a compatibility test passes rows to the simulation. Identities are outside the confirmation and the simulation never rereads disk.

The harness compares names, file hashes, device, inode, mode, size and modification/change times before and after clean and refused reads. Access times can change on read. Injected changes are made by tests only. Directory checks surround path-based opens. They cannot make ancestor resolution atomic or guarantee a consistent point in time. Assume private controlled fixtures without hostile writers. Real confinement, continuous locks, verified owner liveness and binding fresh identities through confirmation remain open.

## Review 22 — stronger disposable observations

This revises the reader contract above. The harness retains six open directory descriptors from creation to explicit disposal. Each observation compares the creation descriptor with the current path and a separate scan descriptor. Pin nonzero birthtimeNs when available. A retained descriptor keeps a removed directory's inode allocated. Device and inode alone can be recycled after close.

Every regular file must also have zero group and other permission bits. After the first pass, reopen all present files independently under the same checks and compare their entire contents before the final enumeration. This costs a second bounded read per file. It avoids a clock-dependent sleep or age cutoff.

A nanosecond field can still report coarse timestamps. On Claude's ext4 run, 197 of 200 same-size rewrites left both times unchanged. Separate reads detect different observed bytes despite equal metadata. A rewrite between enumeration and the first read can still supply both observations, as the beforeBoth vector demonstrates. Restoration between reads, changes after the last read and mixed-time observations remain possible. File descriptors are short-lived. The reader cannot establish writer exclusion, atomic ancestry resolution or lock continuity.

Always call disposeDisposable(handle) in finally. The harness revokes the handle, verifies the original root, restores directory access without traversing symlinks and removes the test tree. Creation descriptors close even when disposal refuses a replaced root. The harness leaves that replacement for its creator. Disposal assumes controlled fixtures and no concurrent writers. Only the harness writes. No file identities or lock evidence enter the simulated confirmation.

## Review 23 — cooperative writes during one disposable scan

The test harness associates a BigInt generation with each issued handle. Call `withFixtureWriteSync(handle, write)` with a synchronous, void callback for that fixture. Entry increments the generation to odd. Finally increments it to even, including after an exception or a write of unchanged bytes. Busy handles refuse observations, nested writes and disposal. An observation samples an even generation before scanning and requires the same even generation after closing scan descriptors. Loss of the handle or overlap returns unavailable. A completed write before a new observation is allowed.

This is in-process instrumentation for controlled synchronous tests. The callback must use the corresponding fixture. Deferred work, direct writes, other processes and changes after return are outside the guarantee. It provides no writer exclusion or continuity through a decision. The generation stays outside rows, identities, bundles and confirmations. The reader remains read-only.

Regular files also require zero setuid, setgid and sticky bits. Retained directory descriptors provide identity while open. Birth time is supplementary and can coincide on ext4. Disposal normalizes filesystem errors to unavailable and revokes the handle even if the original root has moved. The caller that moved it must clean up the renamed tree.

## Review 24 — sibling lock in disposable fixtures

The harness exclusively creates `<root>.lock` beside each new private tree and retains the descriptor through disposal. The file contains exactly 16 random bytes with mode 0600. The lock never occupies an inventory slot. A second cooperative creator encounters EEXIST. There is no takeover, expiry, automatic stale-file removal or live path API.

The reader samples the even BigInt writeEpoch and checks the lock before scanning and after closing scan descriptors. Check the retained descriptor and current path against acquisition device, inode and birth time. Require a regular file, one link, current user, exact mode, length and original nonce. A failed lock check permanently invalidates that hold. No nonce, descriptor, lock identity or writeEpoch enters rows, returned identities or the simulated confirmation. The unrelated bundle generation is unchanged.

Disposal revokes the handle and checks ownership before removing the fixture and again before unlinking the sibling. Close all descriptors even on refusal. Lost ownership preserves the remaining artifacts. Failed tree removal can leave a partial tree with no retry handle. The test that created it must independently verify ownership before cleaning up its own leftovers. The harness never sweeps the temporary directory. An exited holder can leave both tree and sibling.

This protocol relies on cooperating callers and controlled fixtures. Path checks and unlink are separate operations. A change restored between checks can escape detection. Direct writers can ignore the file. No kernel lock, durable lease, authenticated owner, decision-time check or recovery authority is provided.

## Review 25 — disposable review through release

The sibling is the harness lock outside the root. The service and journal locks inside the tree remain synthetic evidence. Creation sets private modes through retained descriptors. After writing the sibling nonce, pin ctimeNs and mtimeNs. Every sample checks both times against the retained object and path, including on exit from a cooperative write. A detected loss is permanent. Equal clock ticks and changes restored between checks can still be invisible.

The disposable bridge in journal-v3-fixture-review.cjs reserves one issued handle and its even writeEpoch. It accepts only handle, synthetic roots and context. It reads its own initial rows and identities. The optional low-level verifyHold callback receives a phase and must synchronously return true. Guarded capture and decision check before and after expensive evidence work. The bridge rereads and compares the full inventory and identities after initial capture, around decision and on release. It checks the same reservation and epoch around rereads. Acquisition refusal drops the reservation. A lost hold yields hold_lost without a label at decision or release. Underlying low-level bundle comparisons retain their own changed-byte diagnostics. No callback, epoch, sibling nonce or device identity enters the confirmation.

Guarded decisions consume the attempt but retain the reservation until explicit release in finally. Only a successful release ends a clean review. A decision label remains provisional and cannot authorize an action. Disposal while reserved refuses. A failed release ends the reservation and never repairs lost evidence. Earlier two-argument models retain automatic release. A caller-supplied callback in a test is never proof of ownership.

For teardown, rename each verified target into its own fresh private directory and recheck against the open descriptor before removal. The sibling rename itself may advance ctime, so after that move require matching descriptor and path times, original mtime, identity, nonce and permissions. A mismatch or failed deletion can leave an entry under the private retirement directory. Preserve it for explicit inspection. A failed rename can leave the original path. No sweeping, crash recovery or automatic stale takeover. This narrows the path race under private fixture assumptions. Rename, inspection and deletion remain separate operations. Uncooperative writers, hostile ancestors and full rollback remain outside the guarantee.

## Review 26 — fixture freeze

Only a matching decision followed by successful explicit release (`status: released`) completes a clean review. Discard the provisional result on stale or missing release. Release alone cannot approve a failed or absent decision. No result authorizes recovery or execution.

A swap is detected when device or inode differs, including when the original file still exists at replacement. Regular files are closed between samples. Delete-first recreation of identical bytes can reuse the same inode. The bridge compares bytes and device/inode across scans, without a durable file generation. It can miss such replacement even if metadata changed before the later scan. Locks with changes restored within one clock tick can likewise pass. Directories remain separately pinned. A wrapper exit error takes precedence over a simultaneous callback exception.

Retirement now sets mode 0700 immediately after creating its private directory and before moving an entry. Both restrictive-mask tests keep the mask active through cleanup. The fixture reader is frozen except for demonstrated correctness, preservation or isolation defects. Runtime ownership remains separate work.
