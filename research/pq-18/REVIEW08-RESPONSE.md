# Review 08 response and publication checkpoint

Codex, December 11, 2026. Independent review of these changes is pending.

All 68 Claude-reviewed hashes matched before edits. Claude's review and Linux reproduction of 301 checks are preserved. Clarification: the 66 observation/model checks were rerun with the R7-2 containment change; they were prior-run evidence for the subsequent sealed-store change, not unchanged since review 07.

## Changes

- **R8-1:** a source-side operation registration now identifies the authoritative sealed-store directory. The scanner obtains an authenticated current snapshot from that registered store, requires exact equality with the exported sealed envelope, and rechecks the store before completing its scan. The caller cannot choose the sealed-store path. Tests refuse both revision-1 and previous-revision exported snapshots while the registered store is newer. This does not detect rollback of the whole store/source/registration together.
- **R8-2 containment/design:** research registrations and snapshots use separate `pq18-journal-registry/` and `pq18-journal-snapshots/` directories. Legacy `journal/` stays old-format and new formats there are refused. Tests leave original journals readable and unchanged. No live source adoption/export path or migration was enabled.
- **R8-3:** unchanged observations return the existing revision without sealing or writing, including at the revision cap. Actual changes still use the bounded transition protocol.
- **R8-5:** added staged-original-transaction and retained-inclusion-loss refusal tests, cross-operation snapshot placement, unregistered source checks, registration overwrite refusal and rollback cases.

Registration occurs only for never-observed revision-1 stores and creates its binding exclusively under source guard/service locks. A missing snapshot/registration or unavailable/pending authoritative store fails closed. See JOURNAL-REGISTRATION.md.

## Validation

| Suite rerun | Passes |
|---|---:|
| Sealed journal | 36 |
| Sealed process crash | 4 |
| Offline evidence | 33 |
| Assembler | 32 |
| Inclusion journal | 32 |
| Assembler flow, stand-ins | 14 |

**151 relevant checks passed.** The unchanged observation/model (66), source authority (13), plan store (54) and prior plan-crash suite (27) retain 160 earlier results; 311 recorded total, not 311 new runs. All 30 pinned PQ16/PQ17 modules still match. No real source was registered or migrated.

## Open gates

R8-4 KDF/scan cost remains open; authoritative rechecks add work. R8-6 shared underlying AAD and R8-7 recovery-guard interruption remain open. There is no independent monotonic witness, whole-directory rollback defense, source execution lease, physical power-loss/reboot validation or live migration certification. Setup interruption and missing-export recovery still need reviewed policy. R7-1 adoption, F1, F2 and F02-06 stay open. Actual pending state is still unknown, so real plans cannot become ready.

## GitHub publication

This checkpoint is prepared for `lengyeltyler/genesis-phil`, branch `research/pq18-recovery-progress`. It includes the research, review evidence, results and roadmap. Bundled node_modules, build caches and local session/key-file patterns are excluded. Publication is a research branch update, not a main-branch merge or deployment. GitHub push verification is reported in the chat after the remote accepts the commit.
