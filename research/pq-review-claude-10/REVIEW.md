# Claude review 10 — sealed-store identity binding and the snapshot export contract

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-11 UTC.
Branch `research/pq18-recovery-progress`, commit `8560bb9`. The working tree was clean apart from this new directory.
Scope: review only. Code and original results were preserved. Reruns used a disposable copy, which has been deleted. No live registration, secrets, signing, broadcasting or migration.
**Not a production certification. All adoption, execution and physical-durability gates stay open (R7-1 adoption, F1, F2, F02-06).**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (77 entries: pq-18 `.cjs`, `.md`, `results/*.json`, `results/*.sha256`, and `../ROADMAP-STATUS.md`).
- **[RAN]**: executed by Claude.
- **[CODEX]**: reported by Codex and not reproduced.
- **[UNTESTED]**: tested by nobody.

## 0. Integrity
- [RAN] `results/current-revision-review.sha256`: 55/55 match, and it now includes `../ROADMAP-STATUS.md`. `results/source-sha256.json`: 32/32 match. The 30 pinned PQ-16/PQ-17 files: 30/30 match.
- [RAN] Against my review-09 manifest, 12 entries changed: ../ROADMAP-STATUS.md, CLAUDE-NEXT-REVIEW.md, JOURNAL-REGISTRATION.md, README.md, SEALED-JOURNAL-STORE.md, coordinator-evidence.cjs, journal-registration.cjs, sealed-fixtures.cjs, sealed-journal-store.cjs, sealed-journal-tests.cjs, results/current-revision-review.sha256 and results/source-sha256.json. New: REVIEW09-RESPONSE.md, SNAPSHOT-EXPORT-DESIGN.md, store-identity-tests.cjs and results/store-identity-tests.json. `git diff bc6b2c6 8560bb9` agrees.
- [RAN] All 11 original `results/*-tests.json` remain darwin records.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5; all eleven suites)

| Suite | Codex | Claude | Class |
|---|---|---|---|
| sealed-journal-tests | 36 | **36 pass** | Actual collector (synthetic MPT provider), actual scanner/assembler on fixture-exported snapshots; labelled authenticated malformed fixtures |
| store-identity-tests | 13 | **13 pass** | Actual scanner/assembler/collector. One test replaces `Sealed.open` on the shared module object inside the test process to change the store between reads |
| sealed-crash-tests | 4 | **4 pass** | Real child exits |
| evidence-tests | 33 | **33 pass** | Actual scanner |
| assembler-tests | 32 | **32 pass** | Actual acquisition; pending unknown, so no ready plan |
| inclusion-tests | 32 | **32 pass** | Pure transitions and refusal |
| assembler-flow-tests | 14 | **14 pass** | **Private acquisition stand-ins**, fabricated clear pool (not real ready-path coverage) |
| tests (observation/model) | 66 | **66 pass** | Actual collector/model |
| authority-tests | 13 | **13 pass** | Disposable registration |
| plan-tests | 54 | **54 pass** | Plan store |
| plan-crash-tests | 27 | **27 pass** | Real child exits, one SIGKILL |

**All 324 checks reproduce.** That includes the 160 Codex labels "prior", rerun here against current code.

## 2. Verified code facts

### 2.1 Store identity binding (R9-1)
- [CODE] `initialize` generates `storeId = randomBytes(32)`. It writes v2 metadata `{schema:'Phil.PQ18.JournalStore.v2', encrypted: seal({JournalStoreMetadata.v2, scope, storeId})}` and a v2 record containing `storeId`.
- [CODE] `open` unseals the metadata, requires the exact keys and scope, takes `storeId` from the authenticated metadata, and, if `storeId` was required, asserts equality. Every `metadata()` call re-compares the raw metadata bytes. `decode` requires `record.storeId === storeId`. The stage (`JournalTransition.v2`) carries `storeId`, which is checked. `transition` requires `next.storeId === old.storeId`.
- [CODE] `register` derives `storeId` from the authenticated current record and writes `JournalRegistration.v2`, whose exact keys include `storeId` (64 hex).
- [CODE] The scanner opens the store with `storeId: registration.storeId`.
- **Result:** the identity is bound across metadata, record, stage, registration and scanner [CODE].
- [RAN] The identity is present in all three places. A wrong required identity refuses both open and decode. Changing the registration identity refuses the scan. A staged identity change makes recovery refuse.

### 2.2 Fresh-store substitution and one-sided rollback
- [RAN] A fresh store with the same scope at the registered path is refused, even with a matching new snapshot, because it gets a new random identity.
- [RAN] Rollback of only the store, or only the snapshot (review 09), is refused.
- [CODE] As documented, these are **not** covered: a password holder re-sealing under the old identity, coordinated rollback of registry, store and snapshot, or rollback or forking of the complete original store directory (same identity). The identity is not an external rollback witness.

### 2.3 Missing or extra evidence and mid-scan changes (R9-3)
- [RAN] A missing or extra registration or snapshot refuses the entire scan. A pending stage refuses the scan. A store change between the initial read and the L87 recheck refuses it.
- [CODE] The between-read test mutates the shared `sealed-journal-store` exports in the test process. No production injection API exists: the exports are `initialize, open, decode, limits, _test.hooks`. See R10-3.

### 2.4 v1 refusal and absence of migration or export
- [CODE/RAN] v1 store metadata, `SealedJournal.v1` envelopes, `JournalTransition.v1` stages and `JournalRegistration.v1` files all fail their exact-schema checks. There is no migration code.
- [CODE] Only `sealed-fixtures.cjs` and the test files write `pq18-journal-snapshots/`. `journal-registration` only creates the directory, and the scanner only reads. There is **no export writer**.
- [CODE] There is no send, sign, mine or broadcast path in runtime modules. The only `signTransaction` is the disposable relay key in `assembler-fixtures.cjs`, unchanged since review 06. Real `pendingRelay` remains unknown, and every output is `executable:false`.

## 3. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R10-1 | Low — design precondition for export | coordinator-evidence L58; SNAPSHOT-EXPORT-DESIGN | The scanner compares the exported snapshot with the current envelope **without authenticating the snapshot**. It therefore cannot tell "export pending" (snapshot = an earlier revision of this identity) from "snapshot ahead of store" (rollback of the store alone) or "foreign/forged" bytes. All three collapse into generic unavailability. The design's distinct states ("export pending", "inconsistent: snapshot ahead") require exactly this classification, and an export reviewer must not mistake an ahead snapshot for a stale one. | In the export-review path, decode the snapshot with the pinned `storeId` and compare revision and `previousHash` chain links. Classify it as `export_pending` (behind, and in the chain), `snapshot_ahead` (preserve as a rollback witness) or `foreign/invalid`. The scanner should still refuse in every case. |
| R10-2 | Low — cost (R8-4 / R9-4 grow) | scanner per registered op | Each registered operation now costs 3 scrypt unseals per open-and-snapshot (metadata, the open-time record decode, the snapshot decode), so 6 per scan and 12 per assembler round. R10-1 would add another. | Same as R8-4: derive a per-session key once, and reuse a single authenticated handle for the recheck where the lock bracket allows it. |
| R10-3 | Info | test technique | The mid-scan test works by replacing `S.open` on the mutable exports of `sealed-journal-store`, the same object that `coordinator-evidence` calls. This is test-only and within the documented "not a sandbox for same-process code" limit. It also shows that runtime module exports are mutable. | Freeze the runtime module exports, and move this test to a private `Module` load like the assembler-flow harness. |
| R10-4 | Info — export contract gaps | SNAPSHOT-EXPORT-DESIGN | The contract is sound in direction: lock order source→store, bound prior digest, staged and authenticated, roll-forward only, ahead-snapshot preserved, no fallback. Before implementation it should also specify: (a) where the export stage lives, and how scanner inventories treat it (today any extra file in `pq18-journal-snapshots/` refuses the whole scan); (b) that the **initial export is the recovery path for "registered, snapshot missing"** after an interrupted registration, and its preconditions; (c) a supersession rule when the store advances while an export stage exists; (d) a stage size and archive quota; (e) owner and purpose names for new locks, so that stale-lock review can recognise them, plus a guard-takeover path (R8-7 pattern). Codex already lists (c)–(e) as unsolved. | Add these to the design and review it before writing any export code. |

Assessment of the stated limits: identity is correctly described as non-attesting. It does not defend against the password holder or against coordinated or whole-store rollback, and export/setup interruption has no recovery yet. The docs (SEALED-JOURNAL-STORE §"Review 09 identity binding", JOURNAL-REGISTRATION, ROADMAP-STATUS) state this accurately, with no adoption or production claims [CODE].

Still open: R8-4, R8-6, R8-7, R9-2 (export implementation), R9-5, setup/export interruption, whole-store rollback, execution lease, pending pool, inner SLH-DSA validation, custody, provider canonicality, physical durability, F3/F4/F5, R6-5/6/7, R7-4/5/6, and F02-06.

## 4. Smallest next disconnected step
**A read-only snapshot classifier (R10-1), plus the export-contract additions (R10-4a–e) as a reviewed design.**
- A pure function `classifySnapshot(registration, store, snapshotBytes)` that authenticates the snapshot under the pinned identity and returns one of `current`, `export_pending`, `snapshot_ahead`, `foreign_or_invalid` or `missing`. It performs no writes.
- The scanner keeps refusing every non-`current` result, but with the classified reason.
- Tests on disposable fixtures cover each class: behind by one and behind by several, ahead after store-only rollback, another store's snapshot, and a tampered snapshot.
This gives the future export review the evidence it needs without adding any writer.
