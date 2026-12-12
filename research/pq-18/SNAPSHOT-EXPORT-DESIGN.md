# Snapshot export contract — design only

December 11, 2026. No export writer, migration or execution connection is implemented. Tests alone copy sealed envelopes into disposable source snapshots.

## States

- Unregistered: legacy evidence only; an unexplained snapshot is refused.
- Registered, snapshot missing: setup/export incomplete; the entire research scan refuses.
- Current: registered store ID and scope match, no journal stage exists, and snapshot bytes describe the exact committed envelope. Scan eligibility is not execution permission.
- Export pending: the registered store has committed a newer envelope than the snapshot, or initial export is incomplete. The scanner reports a specific refusal; this is not a persisted flag or permission to use stale data.
- Store recovery required: a journal stage/temp exists. Resolve that separately before reviewing any export.
- Inconsistent: identity mismatch, unexplained missing/extra files, or snapshot ahead of the store. Refuse and preserve evidence; do not silently overwrite a potentially useful rollback witness.

## Proposed reviewed export

A future review must bind the canonical source, registration bytes, store ID, operation, committed revision/envelope digest and exact prior snapshot digest (or explicitly reviewed initial absence). Acquire source recovery/service locks before store recovery/journal locks, matching scanner ordering. Authenticate the registered committed store and prior snapshot. Refuse pending journal recovery, unexpected history, scope or ID changes. Do not infer inclusion history for old observed journals.

Prepare a bounded, authenticated export stage carrying the reviewed old and new snapshot digests and proposed envelope. Revalidate under the same locks before installing. Write and fsync a private temporary file, rename atomically, fsync the directory, then remove the stage durably. Unchanged exports are no-ops. Stage size, quota, lock-owner recovery and interrupted-initial-registration rules must be specified and tested before implementation.

Recovery must require explicit review and roll forward only when the current registration/store still authorizes the exact proposed envelope. It must distinguish an interrupted export from an interrupted journal commit. If the store advanced again, preserve the stage and refuse automatic replay; a separately reviewed supersession policy is needed. Never discard an ahead-of-store snapshot as routine stale data.

A subsequent store update makes export pending again; scans remain unavailable until a reviewed current export completes. No fallback to the legacy journal, stale snapshot or a ready plan is permitted. Two coordinated file rollbacks, malicious password holders and whole-source cloning remain outside local snapshot comparison guarantees.

## Next implementation gates

Review this contract, define setup interruption and missing-data recovery, then implement only in throwaway sources with crash checks at every durable boundary. Keep signing, broadcasting, live migration and unlock optimization disconnected.

## Review 10 decisions — proposed, not implemented

The read-only classifier now authenticates both envelopes under the pinned identity and reports `current`, `export_pending`, `snapshot_ahead`, `foreign_or_invalid`, or `missing`. Equal revision numbers require exact envelope equality. Original transaction fields must agree. The scanner accepts only current; invalid JSON and unsafe snapshot reads are invalid. Extra unregistered files, store stages, invalid store identity and other source failures still refuse through the broader evidence boundary.

`export_pending` means only that the authenticated snapshot revision is lower. It does not prove ancestry, uninterrupted history or permission to overwrite. A snapshot ahead of the store is preserved as potential rollback evidence. The session password holder and coordinated rollback limits remain. Successful classification is a momentary observation, not an execution lease.

### Stage location and limits

Reserve a separate source directory `pq18-export-state/<operationId>/`, outside the snapshots directory. Each operation may have only `export.staging`, `snapshot.tmp` and `archive/`. A future scanner must refuse any pending stage/temp or unknown export-state artifact before accepting a snapshot, including when snapshot and store currently agree. The current scanner now refuses any object named `pq18-export-state` (including an empty directory) before inspection and again before success. A future reviewed writer must replace this blanket refusal with a stage-aware gate in the same release; older scanners remain unavailable.

Stage envelope limit: 2 MiB, including complete previous and proposed sealed snapshots and exact registration/source identity bindings. Temporary snapshot limit: 512 KiB. One pending stage per operation. Per-operation archive: at most 16 items and 32 MiB total; refuse without eviction when either limit would be exceeded. A source-wide reservation cap of 64 MiB covers active stages, temporary exports and archives; enforce it under the source service lock before writing. These proposed quotas need boundary and crash tests before use.

### First export and interrupted registration

A completed, valid registration with no snapshot is completed by an explicitly reviewed first export. The review binds snapshot absence and the authenticated committed store. This handles interruption after registration publication; it does not repair a torn or missing registration. Partial registration bytes, unexplained pre-existing snapshot files and uncertain registration provenance remain preserved and unavailable until a separate registration-recovery design is reviewed. No automatic reconstruction or downgrade to legacy evidence.

### Store advancement during export

Hold source guard/service then sealed-store guard/journal locks while validating and installing a reviewed export. A recovered export stage is usable only if the store still equals its proposed envelope and the actual snapshot equals the staged old or new envelope. If the store advanced, refuse replay. Preserve the stale stage; do not silently replace it or install an intermediate snapshot. A separately reviewed supersession operation must archive the full stage and its hashes before a fresh export review; archive exhaustion refuses. Supersession is a later design/implementation gate, not implied permission here.

### Locks and stopped-owner recovery — revised after review 11

Normal export would use source `recovery.guard` and `service.lock` with purpose `snapshot-export`, then the existing store guard/journal locks. Remove the earlier proposal for a separate source export takeover lock: there must be one mechanism for the shared source guard.

The existing PQ-17 source guard review/takeover mechanism is the sole proposed dispatcher and serialization mechanism. Before export support, it must gain an explicit purpose allowlist: existing recognized PQ-17 purposes follow their existing review path; `snapshot-export` invokes an export-specific evidence review through that same takeover serialization; every unknown purpose refuses. This is a required future change, not a property of the unmodified PQ-17 helper. Do not use old recovery tools on a future export-enabled source.

Export-specific review must bind source identity, exact guard/service lock bytes, stopped host/boot/process-start identity, registration and export-state inventories and store/snapshot hashes. Preserve evidence under the quota and require explicit hash-bound confirmation. Refuse live, unknown, foreign or changing owners and service ownership outside the reviewed operation. Archive before moving a reviewed stale lock, using the existing serialized guard-takeover primitive. Reinspect before any subsequent recovery. Do not clear a source guard through an independent export helper.

Store guards remain a separate unresolved recovery boundary: no source takeover may remove a sealed-store guard. Nested takeover remains unsupported; interruption of the takeover mechanism preserves evidence and requires separately reviewed offline recovery. Physical power-loss/reboot validation remains open.

### Bounded quota inventory

Propose at most 256 operation directories in `pq18-export-state`, with canonical registered numeric IDs, depth limited to operation/archive. Count every file and directory using bounded directory iteration; stop at the limit plus one, rather than loading an unbounded listing. Per operation allow only one stage, one temp and one archive directory with at most 16 regular files; refuse symlinks, unknown types/names, duplicate operation aliases or deeper paths. At most 256 × 20 entries are visited beyond the root before refusal, with each name limited to 128 UTF-8 bytes. Bound the root enumeration separately to 257 entries.

Under the source service lock, sum file sizes with checked integer arithmetic, enforce the 64 MiB source cap, 32 MiB per-operation archive cap and per-file limits, and reserve the full worst-case upcoming stage/temp/archive bytes before any write. Recheck identities/sizes on open; same-user hostile mutation remains outside cooperative lock guarantees. Refuse on any read error, race, unknown artifact or exhausted count/byte quota. No automatic pruning. These inventory and reservation rules need tests before any implementation.

See JOURNAL-V3-PROPOSAL.md for the required authenticated ancestry proposal. Current v2 export_pending does not establish ancestry and cannot authorize an export writer.

## Review 12 forward-compatibility amendment

The current scanner now enumerates the source root before inspection and before success. It permits only the exact known research names pq18-plan-authority.json, pq18-journal-registry and pq18-journal-snapshots; other ASCII case-insensitive pq18-* entries refuse, including symlinks and sibling temporary names. Root enumeration is bounded to 10,032 entries and does not follow unknown entries. Existing validation still checks the allowed artifacts. Exact pq18-export-state retains its existing refusal reason; other reserved names report unknown_pq18_artifact. This remains a cooperative snapshot check, not protection from transient hostile edits between observations.

A future export-enabled source needs a new source version plus tested refusal by legacy tools and reviewed recovery dispatch; purpose routing requires a new baseline. Exact-byte digest and no-reseal requirements are in JOURNAL-V3-PROPOSAL.md. None of these proposed format changes is implemented.

## Reserved namespace requirement

Every future export writer artifact in a source root, including setup directories, temporary files, stages, archives and lock/takeover names introduced by export support, must use the reserved pq18- prefix or live underneath a reserved pq18- directory. Never stage through an unprefixed sibling or system temporary file as an implicit part of source publication. Existing shared recovery.guard/service.lock names are pre-existing coordination primitives, not new export artifacts. Other legacy root entries remain outside this reserved-name check. A future implementation must test that every introduced artifact is visible to the forward-compatibility guard before adopting it.

## Review 15 decisions

For a future update to an existing snapshot, require an exact immediate parent and a verified adjacent transition. A longer gap is endpoint-consistent at best. Preserve both records and refuse the update pending separate review. Initial absence remains a separate gate.

The 2 MiB export-stage proposal cannot contain two maximum base64 records inside hex-encoded ciphertext. Their ciphertext alone takes 2,796,208 bytes before framing or source bindings. Keep that design blocked pending a separate sizing and quota review. The disconnected journal-stage experiment uses its own derived bound under 3 MiB. It does not change the export budget or authorize a writer.
