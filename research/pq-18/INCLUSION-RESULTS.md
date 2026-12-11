# PQ-18 inclusion-retaining journal results

Codex, December 11, 2026. Independent review pending.

Implemented `Phil.PQ18.ObservationJournal.v1` in a pure disconnected transition module, plus a read-only scanner adapter. The latest checked inclusion block, original transaction hash and outcome survive receipt disappearance and reorg. Re-inclusion updates the latest block for the same original transaction. A head behind the saved inclusion is recorded as uncertainty.

Observation updates require the actual collector's process-local provenance and exact trusted scope, original operation and previous inclusion. New records enforce consistency among state, observed flag, current receipt and retained inclusion. Legacy selected journals that claim prior observation through state, flag or receipt remain blocked rather than being treated as never observed. No lost inclusion is reconstructed.

The new-format reorg fixture now reaches the actual assembler/decision model, where unknown pending state still blocks retries. There are no new ready plans, signatures or broadcasts. Existing live journal writers and all 30 pinned PQ16/PQ17 modules remain unchanged.

## Fresh checks

| Suite | Passes |
|---|---:|
| Inclusion format/transitions/read integration | 31 |
| Observation/model regressions | 60 |
| Offline evidence regressions | 33 |
| Assembler actual acquisition regressions | 29 |
| Assembler stand-in flow regressions | 14 |

**167 fresh checks passed.** The unchanged authority (13), plan-store (54) and process-crash (27) suites retain earlier results, not new reruns: 261 recorded total. The 14 flow tests still use explicit test-only acquisition stand-ins; none establish real ready-flow support.

## Limits and next step

R6-2 is addressed only in the new format, pure transition model and read path. There is no durable writer, source-session migration or interrupted-write recovery for the new journal. Existing real reorged journals still lack their old receipt and remain blocked. Do not place the new format into an active legacy wallet. R6-4's false-observed selected legacy case is now refused; new-format records require state/receipt consistency.

Persisted history remains local metadata, not cryptographically authenticated chain evidence. Provider canonicality is trusted and inner SLH signatures are not verified. Latest inclusion is retained, not a full fork archive. The collector's F4 label is unchanged; only the new journal transition handles head-behind uncertainty. Other connection blockers remain open.

Next: independent review of the source-authority/history-transition changes and this new journal, then define bounded durable journal persistence and recovery before any source-format adoption. Signing, broadcasting and unlock optimization remain disconnected. See INCLUSION-JOURNAL.md for the format and API.
