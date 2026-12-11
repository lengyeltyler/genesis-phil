# Registered current journal and separate snapshot directory

December 11, 2026. Disconnected research; independent review pending.

The source's existing `journal/` contains only legacy PQ11 journals. The scanner now rejects new-format envelopes in that directory. Setup and scans never overwrite those files. This avoids feeding an incompatible format to legacy unlock/recovery. Tests validate that the original legacy journal remains readable; a full live-wallet adoption/recovery certification is not claimed.

New public registrations live in `pq18-journal-registry/<operationId>.json`; sealed read snapshots live in `pq18-journal-snapshots/<operationId>.json`. Registration binds source session, authoritative plan-store ID, operation ID, random sealed-store ID and a canonical private path to a separate sealed store. `journal-registration.register` holds source recovery/service locks, validates source authority and the original legacy transaction, and registers only a never-observed revision-1 store. Creation is exclusive; there is no replacement/migration API. Only throwaway sources are registered in these tests.

Registry and snapshot inventories must match exactly and correspond to existing legacy journals. A missing registration/snapshot, changed marker, unavailable store or pending store transition fails closed. The scanner locates the store through the source registration, never a scan caller's path parameter. It obtains an authenticated record and envelope in one locked `snapshot()` call and requires the read snapshot to equal that current envelope. It rechecks the registered store before finishing the scan, alongside source bytes and inventories. The assembler's second scan repeats this boundary.

Restoring revision 1 or the immediately preceding exported snapshot while the registered store is newer is refused. This is not a defense against rolling back the entire registered store, registry and source together, hostile same-user edits, or A-to-B-to-A changes between reads. No monotonic independent witness or source execution lease was added. Legacy wallet code still ignores the research authority markers.

Snapshots are written only by explicit test fixture setup. There is no production export/adoption path. A partial registration or missing snapshot blocks research scans; reviewed setup/recovery policy remains to be built. Registration's new lock purpose has no stale-guard takeover path. The separate directories avoid the old-format journal hazard but do not authorize live adoption.

The store now compares the derived journal to the current journal before sealing. An unchanged observation returns the existing revision and writes nothing, including at the 64-revision cap. Actual changes still increment exactly once and retain the cap. KDF cost remains open and authoritative rechecks add work; no multi-journal throughput claim is made.

Registration format v2 pins the ID authenticated by the store metadata and record. Scanner opens require that ID. Fresh initialization always generates a new ID, so path reuse does not preserve authority. Old registration formats are refused. SNAPSHOT-EXPORT-DESIGN.md defines proposed export states; recovery and export remain unimplemented.
