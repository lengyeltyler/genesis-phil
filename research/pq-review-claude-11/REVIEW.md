# Claude review 11 — read-only snapshot classification and the revised export design

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-11 UTC.
Branch `research/pq18-recovery-progress`, commit `2021153`. The working tree was clean apart from this new directory.
Scope: review only. Code and original results were preserved. Reruns used a disposable copy, which has been deleted. No live wallets, secrets, signing, broadcasting, export writing or migration.
**Not a production certification. All live-adoption, execution and physical-durability gates remain open (R7-1 adoption, F1, F2, F02-06).**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (81 entries: pq-18 `.cjs`, `.md`, `results/*.json`, `results/*.sha256`, and `../ROADMAP-STATUS.md`).
- **[RAN]**: executed by Claude.
- **[CODEX]**: reported by Codex and not reproduced.
- **[UNTESTED]**: tested by nobody.

## 0. Integrity
- [RAN] `results/current-revision-review.sha256`: 58/58 match, including the roadmap. `results/source-sha256.json`: 34/34 match. The 30 pinned PQ-16/PQ-17 files: 30/30 match.
- [RAN] Against my review-10 manifest, 8 entries changed: ../ROADMAP-STATUS.md, CLAUDE-NEXT-REVIEW.md, README.md, SEALED-JOURNAL-STORE.md, SNAPSHOT-EXPORT-DESIGN.md, coordinator-evidence.cjs, results/current-revision-review.sha256 and results/source-sha256.json. New: REVIEW10-RESPONSE.md, snapshot-classifier.cjs, snapshot-classifier-tests.cjs and results/snapshot-classifier-tests.json. `sealed-journal-store.cjs`, `journal-registration.cjs` and `decision.cjs` are unchanged.
- [RAN] All 12 original `results/*-tests.json` remain darwin records.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5; all twelve suites)

| Suite | Codex | Claude | Class |
|---|---|---|---|
| snapshot-classifier-tests | 16 | **16 pass** | Pure classifier, plus the actual scanner for every state |
| store-identity-tests | 13 | **13 pass** | Actual scanner (one in-process `Sealed.open` wrapper, review 10) |
| sealed-journal-tests | 36 | **36 pass** | Actual collector/scanner/assembler on fixture snapshots |
| evidence-tests | 33 | **33 pass** | Actual scanner |
| assembler-tests | 32 | **32 pass** | Actual acquisition; pending unknown, so no ready plan |
| assembler-flow-tests | 14 | **14 pass** | **Private stand-ins**, fabricated clear pool (not real ready-path coverage) |
| sealed-crash-tests | 4 | **4 pass** | Real child exits |
| inclusion-tests | 32 | **32 pass** | Pure transitions |
| tests (observation/model) | 66 | **66 pass** | Actual collector/model |
| authority-tests | 13 | **13 pass** | Disposable registration |
| plan-tests | 54 | **54 pass** | Plan store |
| plan-crash-tests | 27 | **27 pass** | Real child exits, one SIGKILL |

**All 340 checks reproduce**, including the 196 labelled "prior unchanged".

## 2. Verified code facts

### 2.1 `snapshot-classifier.cjs` (17 lines; frozen export)
- [CODE] `classify({snapshot, current, password, scope, storeId})`:
  - It first authenticates `current` under the pinned `storeId` and scope, so an invalid current can never report `missing` ([RAN]).
  - A `snapshot` of `null` gives `missing`.
  - Otherwise it authenticates the snapshot under the same pinned `storeId` and scope, and requires `binding raw hash data method request digest` to match the head.
  - Lower revision gives `export_pending`. Higher revision gives `snapshot_ahead`. Equal revision requires exact envelope deep-equality, otherwise it throws.
  - Any exception gives `foreign_or_invalid`.
  - It returns only `{state, executable:false}` and performs no I/O.
- [CODE] **Revision order is diagnostic only.** Nothing verifies that a lower-revision snapshot is an ancestor of the head (see R11-2). The docs say this correctly.

### 2.2 Scanner integration (`coordinator-evidence.cjs`)
- [CODE] Inventory rule changed from "registry == snapshots" to "snapshots ⊆ registry", so a registered entry without a snapshot reaches the classifier as `missing`. An unregistered snapshot still refuses generically.
- [CODE] A present snapshot that fails to read or parse, or is JSON `null`, sets `foreign_or_invalid`. Any non-`current` class sets `snapshotState` and throws immediately. The catch reports `snapshot_<state>`; other failures stay `evidence_unavailable_or_inconsistent`.
- [CODE] **No non-current data is used.** `material = current.record.journal` (the store's authenticated record) is assigned only after `current`. The snapshot is used only as an equality witness and fingerprint.
- [CODE] The assembler still maps any non-ok scan to `offline_evidence_unavailable`. The specific reason is visible only on direct scanner calls, which is acceptable.
- [RAN] The real scanner reports each of the five states without persistent writes. Malformed JSON and JSON `null` are invalid. A same-revision different envelope, a foreign operation and a wrong identity are all refused.

### 2.3 Disconnection
- [CODE] There is no export writer. Nothing references `pq18-export-state`, and only fixtures and tests write snapshots. There is no send, sign or broadcast path in runtime modules. Real `pendingRelay` is still unknown, and every output is `executable:false`.

## 3. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R11-1 | Low — forward-compatibility gate | coordinator-evidence; SNAPSHOT-EXPORT-DESIGN "Stage location" | The design says a future scanner must refuse any `pq18-export-state/<op>/` stage, temp file or unknown artifact, and that the writer and the scanner gate "must ship together". The **current** scanner ignores that directory entirely, so a writer added later (or a stage left by a prototype) would be invisible to any scanner from this checkpoint. | Add the refusal **now**, before any writer exists: if `pq18-export-state/` exists, the scanner refuses with a specific reason (`export_state_present`) until the reviewed gate replaces it. That is cheap and keeps the safety property from depending on release ordering. |
| R11-2 | Low — export precondition | sealed store; classifier | `export_pending` cannot be checked against ancestry, because the store keeps only its latest envelope. A lower-revision snapshot from a fork with the same identity (whole-store copy or password holder, both out of scope) is indistinguishable from a genuinely stale one. A future export would overwrite the one artifact that could expose the fork. | Keep a bounded authenticated chain of prior envelope digests in each v2 record (the revision cap is 64, so ≤64 × 32 bytes). Classify `export_pending` only if the snapshot's digest is in that chain, and otherwise as a new `snapshot_diverged` state that is preserved and refused. This is a format change, so it needs a v3 without migration. |
| R11-3 | Low — cost (R8-4 / R10-2) | classifier | The classifier re-decodes `current`, which the store has already authenticated, and decodes the snapshot. That adds 2 scrypt runs per registered operation: 8 per scan, 16 per assembler round. | Pass the store's already-authenticated record into the classifier and decode only the snapshot (−1). The per-session KDF (R8-4) remains the real fix. |
| R11-4 | Info — test gaps | snapshot-classifier-tests | Code exists but no test covers: (a) an authenticated snapshot with the same scope and identity but different original-transaction fields (L10); (b) a non-current snapshot on a **non-selected** registered operation blocking the selected operation's scan (whole-scan semantics); (c) a lower-revision snapshot from a forked history being classified `export_pending` (documenting R11-2). | Add them, labelled as authenticated malformed fixtures where applicable. |
| R11-5 | Info — design | SNAPSHOT-EXPORT-DESIGN "Locks" | Export takeover reuses the **shared** source `recovery.guard`, which PQ-17 has its own guard-takeover procedure for. Two takeover mechanisms acting on one guard need a single, ordered rule. The design's "refuse any service owner outside this recognized export operation" is the right direction. The source-wide 64 MiB cap requires walking all `pq18-export-state/*` directories under the service lock, which has a cost bounded only by the 10,000-operation limit. | Specify which procedure owns a stale source guard according to the lock's recorded purpose, and give the quota walk a bounded inventory. Keep nested takeover unsupported, as stated. |

**Assessment of the export design (proposed, not implemented).** It is sound and conservative:
- the stage lives outside the snapshots directory
- bounded quotas that refuse without eviction
- the first export completes only a fully published registration, and torn registration is left for separate recovery
- refuse replay if the store advanced, and preserve stale stages pending a separately reviewed supersession
- explicit, hash-bound stopped-owner takeover, with nested takeover unsupported

Before any writer is built, it still needs R11-1, R11-2 and R11-5, crash tests at every durable boundary, and power-loss/reboot evidence.

Still open: R8-4, R8-6, R8-7, R9-5, export implementation, setup/registration interruption, whole-store rollback, execution lease, pending pool, inner SLH-DSA validation, custody, provider canonicality, physical durability, F3/F4/F5, R6-5/6/7, R7-4/5/6, and F02-06.

## 4. Smallest next disconnected step
**Add the forward-compatible scanner refusal (R11-1) and the R11-4 tests.**
- If `pq18-export-state/` exists in a source, the scanner refuses with `export_state_present`. Test it with an empty directory, a stage file and an unknown artifact.
- Add the three R11-4 tests.
No format change and no writer. Design the R11-2 digest chain as a v3 record proposal for review before the export writer.
