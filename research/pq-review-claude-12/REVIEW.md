# Claude review 12 — export-state refusal, R11-4 regressions, v3 ancestry proposal

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-11 UTC.
Branch `research/pq18-recovery-progress`, commit `7b411e0`. The working tree was clean apart from this new directory.
Scope: review only. Implementation files and original results were preserved. Reruns used a disposable copy, which has been deleted. No live wallets, secrets, signing, broadcasting, migration or export writer.
**Not a production certification. All adoption, execution and physical-durability gates remain open (R7-1 adoption, F1, F2, F02-06).**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (83 entries: pq-18 `.cjs`, `.md`, `results/*.json`, `results/*.sha256`, and `../ROADMAP-STATUS.md`).
- **[RAN]**: executed by Claude.
- **[CODEX]**: reported by Codex and not reproduced.
- **[UNTESTED]**: tested by nobody.

## 0. Integrity
- [RAN] `results/current-revision-review.sha256`: 60/60 match. `results/source-sha256.json`: 34/34 match. The 30 pinned PQ-16/PQ-17 files: 30/30 match. PQ-17 is unchanged, so the proposed purpose routing is not implemented, as stated.
- [RAN] Against my review-11 manifest, 9 entries changed: ../ROADMAP-STATUS.md, CLAUDE-NEXT-REVIEW.md, README.md, SNAPSHOT-EXPORT-DESIGN.md, coordinator-evidence.cjs, snapshot-classifier-tests.cjs, and results current-revision-review/snapshot-classifier-tests/source-sha256. New: JOURNAL-V3-PROPOSAL.md and REVIEW11-RESPONSE.md.
  - **`sealed-journal-store.cjs`, `snapshot-classifier.cjs` and `journal-registration.cjs` are unchanged**, confirming that no format changed.
- [RAN] All 12 original `results/*-tests.json` remain darwin records.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5; all twelve suites)

| Suite | Codex | Claude | Class |
|---|---|---|---|
| snapshot-classifier-tests | 22 | **22 pass** | Pure classifier and the actual scanner; synthetic re-sealed and malformed fixtures |
| evidence-tests | 33 | **33 pass** | Actual scanner |
| assembler-tests | 32 | **32 pass** | Actual acquisition; pending unknown, so no ready plan |
| store-identity-tests | 13 | **13 pass** | Actual scanner (in-process `open` wrapper) |
| sealed-journal-tests | 36 | **36 pass** | Actual collector/scanner/assembler |
| assembler-flow-tests | 14 | **14 pass** | **Private stand-ins with a fabricated clear pool, not actual acquisition** |
| sealed-crash-tests | 4 | **4 pass** | Real child exits |
| inclusion-tests | 32 | **32 pass** | Pure transitions |
| tests (observation/model) | 66 | **66 pass** | Actual collector/model |
| authority-tests | 13 | **13 pass** | Disposable registration |
| plan-tests | 54 | **54 pass** | Plan store |
| plan-crash-tests | 27 | **27 pass** | Real child exits, one SIGKILL |

**All 346 checks reproduce**, including the 246 labelled "prior unchanged".

## 2. Verified code facts

### 2.1 Blanket export-state refusal (R11-1)
- [CODE] `refuseExportState()` runs `lstatSync(root/'pq18-export-state')`. Any object type is refused: directory, file or symlink (not followed). ENOENT passes, and any other error rethrows, which gives the generic refusal.
- [CODE] It is called **after** the source `recovery.guard` and `service.lock` are acquired and before any read, and again after the sealed-store recheck and before the final fingerprint re-hash and the successful return. The reason `export_state_present` takes precedence over snapshot reasons. Locks are released in `finally`.
- [CODE] **It does not mutate anything.** There is no unlink or rename, and the scanner writes only its own transient PQ-17 lock and owner files.
- [RAN] An empty directory, a stage file and an unknown file each give `export_state_present` and `unavailable`, with the source file hashes unchanged and the directory still present.
- [CODE] The assembler still reports a generic `offline_evidence_unavailable`, which is acceptable.

### 2.2 R11-4 regressions
- [RAN] **The non-selected operation case.** It builds op 2 (a sealed operation record, a legacy journal, a fresh v2 store, a real `register`, and an exported current snapshot). The scan of op 1 first succeeds with **both** operations registered (`status:'ok'`). Then op 2's snapshot is replaced with `{}`, and the op 1 scan reports `snapshot_foreign_or_invalid`, has no `selected`, and changes no files. This confirms the whole-scan semantics with a genuine positive control.
- [RAN] An authenticated record with an altered original `digest` decodes structurally, but the classifier reports `foreign_or_invalid`, because of the field agreement at L10.
- [RAN] The **v2 fork limitation** is recorded: an older plaintext re-sealed under the same password, scope and identity, with different envelope bytes, classifies as `export_pending`. It is non-executable and unusable by the scanner, which accepts only `current`. This is an expected-limitation test, correctly labelled.

### 2.3 Disconnection
- [CODE] No export writer exists. Nothing creates or interprets `pq18-export-state` beyond the refusal. There is no send, sign or broadcast path in runtime modules. Real `pendingRelay` is still unknown, and every output is `executable:false`.

## 3. Review of the proposals (design only)

### 3.1 JOURNAL-V3-PROPOSAL (authenticated ancestry)
These parts are sound:
- authenticated `ancestorEnvelopeHashes` of length exactly `revision−1` (≤63), with `previousHash` equal to the final entry
- transitions preserve the prefix and append exactly the old envelope's digest
- stage and recovery check the same rule at every commit point
- no API accepts ancestry from a caller
- `current`, `export_pending`, `snapshot_ahead` and `snapshot_diverged` are each tied to a prefix check, and invalid shape is distinct from divergence
- v1/v2 are refused, with no migration
- the password-holder and everywhere-removed-history limits are stated

Required clarifications are R12-2 and R12-3.

### 3.2 SNAPSHOT-EXPORT-DESIGN revisions
- **Single-owner guard routing.** Using the existing PQ-17 takeover serialization as the only dispatcher, with an explicit purpose allowlist and refusal of unknown purposes, is the correct direction. It is **not implemented**, and PQ-17 is unchanged. Implementing it changes pinned PQ-17 modules (R12-4).
- **Bounded quota walk.** The limits are sound: ≤256 operation directories, iteration stopping at limit+1, fixed names and depth, symlink refusal, checked arithmetic, reservation before write, and no pruning. They need the tests listed.

## 4. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R12-1 | Low — forward compatibility | coordinator-evidence `refuseExportState` | Only the exact name `pq18-export-state` is refused, and the scanner does not inventory the source root (`readdirSync(root)` appears 0 times). A future writer that stages through a sibling name (e.g. `pq18-export-state.tmp`, then rename) or any new `pq18-*` root artifact would be invisible to scanners from this checkpoint. That is the same release-ordering hazard R11-1 addressed. | Bound the root namespace: refuse any root entry matching `/^pq18-/i` other than the known set (`pq18-plan-authority.json`, `pq18-journal-registry`, `pq18-journal-snapshots`), using a bounded root iteration. |
| R12-2 | Low — v3 precondition | JOURNAL-V3-PROPOSAL "Hash the complete sealed envelope using the store's existing JSON serialization digest convention" | The current convention is `sha256(JSON.stringify(parsedObject))`, which depends on key insertion order. It only works today because the same code writes and re-reads. A digest that must stay stable across implementations and versions should not depend on that. | Define the v3 digest as SHA-256 over the **exact stored envelope bytes**, or over a specified canonical JSON with published test vectors, and require stored files to be written in exactly that form. |
| R12-3 | Info — v3 semantics | proposal "Equal revision … otherwise snapshot_diverged" | PQ-16 sealing uses a random salt and IV, so re-sealing the same plaintext produces a different envelope at the same revision. Any future re-encryption (password rotation, a format-preserving rewrite) would therefore appear as divergence everywhere. | State that re-sealing without a revision increment is forbidden, or that a re-seal is itself a new revision with an appended ancestor digest. |
| R12-4 | Info — design | SNAPSHOT-EXPORT-DESIGN "Locks" | Purpose routing requires changing the 30 pinned PQ-17 modules, so a new pinned baseline and re-review of PQ-17 lock/recovery are needed. "Do not use old recovery tools on a future export-enabled source" is only a procedural rule. | Make export-enabled sources a new source-format version that old PQ-17 tools refuse at open, so the rule is enforced by format and not by the operator. |
| R12-5 | Info | KDF | The cost is unchanged: 8 scrypt runs per scan and 16 per round (R8-4/R10-2/R11-3 deferred). | Keep it open. |

No correctness or safety bug was found in the implemented changes.

Still open: R8-4, R8-6, R8-7, R9-5, R11-2 (v3 not implemented), R11-3, export writer and recovery, setup interruption, whole-store and coordinated rollback, execution lease, pending pool, inner SLH-DSA validation, custody, provider canonicality, physical durability, F3/F4/F5, R6-5/6/7, R7-4/5/6, and F02-06.

## 5. Smallest next disconnected step
**Reserve the root namespace in the scanner (R12-1), and fix the v3 digest definition (R12-2, R12-3) before any v3 code.**
- Refuse any `pq18-*` root artifact outside the three known names. Use bounded iteration (≤ a fixed limit+1) under the source locks. Test a sibling temp name, a mixed-case name and a symlink.
- Amend JOURNAL-V3-PROPOSAL to define the digest over exact stored bytes (or a specified canonical JSON with vectors), and how re-sealing is treated. Then review the amendment before implementing v3 on disposable fixtures.
