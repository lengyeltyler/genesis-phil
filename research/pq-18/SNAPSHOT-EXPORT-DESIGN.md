# Snapshot export contract — design only

December 11, 2026. No export writer, migration or execution connection is implemented. Tests alone copy sealed envelopes into disposable source snapshots.

## States

- Unregistered: legacy evidence only; an unexplained snapshot is refused.
- Registered, snapshot missing: setup/export incomplete; the entire research scan refuses.
- Current: registered store ID and scope match, no journal stage exists, and snapshot bytes describe the exact committed envelope. Scan eligibility is not execution permission.
- Export pending: the registered store has committed a newer envelope than the snapshot, or initial export is incomplete. The scanner currently reports generic evidence unavailability; this named state is a design concept, not a persisted flag or permission to use stale data.
- Store recovery required: a journal stage/temp exists. Resolve that separately before reviewing any export.
- Inconsistent: identity mismatch, unexplained missing/extra files, or snapshot ahead of the store. Refuse and preserve evidence; do not silently overwrite a potentially useful rollback witness.

## Proposed reviewed export

A future review must bind the canonical source, registration bytes, store ID, operation, committed revision/envelope digest and exact prior snapshot digest (or explicitly reviewed initial absence). Acquire source recovery/service locks before store recovery/journal locks, matching scanner ordering. Authenticate the registered committed store and prior snapshot. Refuse pending journal recovery, unexpected history, scope or ID changes. Do not infer inclusion history for old observed journals.

Prepare a bounded, authenticated export stage carrying the reviewed old and new snapshot digests and proposed envelope. Revalidate under the same locks before installing. Write and fsync a private temporary file, rename atomically, fsync the directory, then remove the stage durably. Unchanged exports are no-ops. Stage size, quota, lock-owner recovery and interrupted-initial-registration rules must be specified and tested before implementation.

Recovery must require explicit review and roll forward only when the current registration/store still authorizes the exact proposed envelope. It must distinguish an interrupted export from an interrupted journal commit. If the store advanced again, preserve the stage and refuse automatic replay; a separately reviewed supersession policy is needed. Never discard an ahead-of-store snapshot as routine stale data.

A subsequent store update makes export pending again; scans remain unavailable until a reviewed current export completes. No fallback to the legacy journal, stale snapshot or a ready plan is permitted. Two coordinated file rollbacks, malicious password holders and whole-source cloning remain outside local snapshot comparison guarantees.

## Next implementation gates

Review this contract, define setup interruption and missing-data recovery, then implement only in throwaway sources with crash checks at every durable boundary. Keep signing, broadcasting, live migration and unlock optimization disconnected.
