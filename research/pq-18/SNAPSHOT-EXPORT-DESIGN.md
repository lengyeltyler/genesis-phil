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

Reserve a separate source directory `pq18-export-state/<operationId>/`, outside the snapshots directory. Each operation may have only `export.staging`, `snapshot.tmp` and `archive/`. A future scanner must refuse any pending stage/temp or unknown export-state artifact before accepting a snapshot, including when snapshot and store currently agree. No such directory is created or interpreted by this change; the future writer and scanner gate must ship together.

Stage envelope limit: 2 MiB, including complete previous and proposed sealed snapshots and exact registration/source identity bindings. Temporary snapshot limit: 512 KiB. One pending stage per operation. Per-operation archive: at most 16 items and 32 MiB total; refuse without eviction when either limit would be exceeded. A source-wide reservation cap of 64 MiB covers active stages, temporary exports and archives; enforce it under the source service lock before writing. These proposed quotas need boundary and crash tests before use.

### First export and interrupted registration

A completed, valid registration with no snapshot is completed by an explicitly reviewed first export. The review binds snapshot absence and the authenticated committed store. This handles interruption after registration publication; it does not repair a torn or missing registration. Partial registration bytes, unexplained pre-existing snapshot files and uncertain registration provenance remain preserved and unavailable until a separate registration-recovery design is reviewed. No automatic reconstruction or downgrade to legacy evidence.

### Store advancement during export

Hold source guard/service then sealed-store guard/journal locks while validating and installing a reviewed export. A recovered export stage is usable only if the store still equals its proposed envelope and the actual snapshot equals the staged old or new envelope. If the store advanced, refuse replay. Preserve the stale stage; do not silently replace it or install an intermediate snapshot. A separately reviewed supersession operation must archive the full stage and its hashes before a fresh export review; archive exhaustion refuses. Supersession is a later design/implementation gate, not implied permission here.

### Locks and stopped-owner recovery

Use existing source `recovery.guard` and `service.lock` with purpose `snapshot-export`; store `recovery.guard` and `journal.lock` retain their existing purposes. No new lock in the snapshots directory. A dedicated `pq18-export-takeover.lock` at the source root serializes explicit export-owner recovery. Never acquire that lock from the normal export path.

A proposed takeover review binds source identity, exact lock bytes, recognized purpose, host/boot/process-start identity, registration, all export stages and snapshot/store hashes. Only a demonstrably stopped recognized owner is eligible. Under the takeover lock, recheck the review, preserve the old lock and complete manifest within the bounded archive, then quarantine it with the existing reviewed-stale-lock primitive. Live, unknown, foreign or changing ownership refuses. Require explicit hash-bound confirmation; no timeout-only deletion. Takeover of a shared source guard must refuse any service owner outside this recognized export operation.

If the takeover lock itself is interrupted, automated nested takeover is unsupported: preserve evidence and require a separately reviewed offline recovery procedure. This avoids pretending the stale-guard issue is fully solved. Shared source/store guard recovery must be reviewed across existing lock owners before an export writer is adopted. Power loss/reboot tests remain separate gates.
