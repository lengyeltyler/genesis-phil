# Claude review 13 — reserved source names and the exact-byte ancestry amendment

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-11 UTC.
Branch `research/pq18-recovery-progress`, commit `ba79a62`. The working tree was clean apart from this new directory.
Scope: review only. Code and original results were preserved. Reruns used a disposable copy, which has been deleted. No live wallets, secrets, signing, broadcasting, migration or export writer.
**Not a production certification. All live-adoption, execution and physical-durability gates remain open (R7-1 adoption, F1, F2, F02-06).**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (84 entries: pq-18 `.cjs`, `.md`, `results/*.json`, `results/*.sha256`, and `../ROADMAP-STATUS.md`).
- **[RAN]**: executed by Claude.
- **[CODEX]**: reported by Codex and not reproduced.
- **[UNTESTED]**: tested by nobody.

## 0. Integrity
- [RAN] `results/current-revision-review.sha256`: 61/61 match. `results/source-sha256.json`: 34/34 match. The 30 pinned PQ-16/PQ-17 files: 30/30 match.
- [RAN] Against my review-12 manifest, 10 entries changed: ../ROADMAP-STATUS.md, CLAUDE-NEXT-REVIEW.md, JOURNAL-V3-PROPOSAL.md, README.md, SNAPSHOT-EXPORT-DESIGN.md, coordinator-evidence.cjs, snapshot-classifier-tests.cjs, and results current-revision-review/snapshot-classifier-tests/source-sha256. New: REVIEW12-RESPONSE.md.
  - `sealed-journal-store.cjs`, `snapshot-classifier.cjs` and `journal-registration.cjs` are unchanged, so no format changed.
- [RAN] All 12 original `results/*-tests.json` remain darwin records.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5; all twelve suites)

| Suite | Codex | Claude | Class |
|---|---|---|---|
| snapshot-classifier-tests | 25 | **25 pass** | Pure classifier and the actual scanner |
| evidence-tests | 33 | **33 pass** | Actual scanner |
| assembler-tests | 32 | **32 pass** | Actual acquisition; pending unknown, so no ready plan |
| store-identity-tests | 13 | **13 pass** | Actual scanner |
| sealed-journal-tests | 36 | **36 pass** | Actual collector/scanner/assembler |
| assembler-flow-tests | 14 | **14 pass** | **Private stand-ins with a fabricated clear pool, not actual acquisition** |
| sealed-crash-tests | 4 | **4 pass** | Real child exits |
| inclusion-tests | 32 | **32 pass** | Pure transitions |
| tests (observation/model) | 66 | **66 pass** | Actual collector/model |
| authority-tests | 13 | **13 pass** | Disposable registration |
| plan-tests | 54 | **54 pass** | Plan store |
| plan-crash-tests | 27 | **27 pass** | Real child exits, one SIGKILL |

**All 349 checks reproduce.** The Linux filesystem is case-sensitive; Codex's macOS run covers the case-insensitive case.

## 2. Verified code facts

### 2.1 Reserved-name root scan (R12-1)
- [CODE] `refuseExportState()` now:
  - uses `fs.opendirSync(root)` with `readSync()` one entry at a time, so the listing is never loaded unbounded
  - refuses at `++count > MAX+32` (10,032 entries), which gives the generic reason
  - always closes the handle in `finally`
  - stats nothing, so symlinks are neither followed nor resolved
  - allows exactly `pq18-plan-authority.json`, `pq18-journal-registry` and `pq18-journal-snapshots`
  - refuses any other name whose ASCII lowercase starts with `pq18-`: the exact `pq18-export-state` reports `export_state_present`, and every other such name reports `unknown_pq18_artifact`
- [CODE] It is called twice, both times under the source `recovery.guard` and `service.lock`: before the first read, and after the sealed-store recheck before the final fingerprint re-hash and success. An enumeration error rethrows, giving the generic reason. Locks are released in `finally`.
- [CODE] The allowed names are still validated by the existing paths: `F.read` uses O_NOFOLLOW for the marker, and `F.inventory` requires a private directory without symlink components.
- [RAN] The cases `pq18-export-state.tmp` (file), `PQ18-Future-State` (distinct mixed-case) and `pq18-future-link` (dangling symlink) each give `unknown_pq18_artifact`, `unavailable` and `executable:false`, with no `selected`. The artifact is preserved (bytes, or link target) and the source `service.lock`/`recovery.guard` are absent afterwards. The earlier export-state cases still pass.
- [CODE] There is no write or removal path. The only writes are the scanner's transient PQ-17 lock and owner files, as before.

### 2.2 Disconnection
- [CODE] No export writer and no v3 code exist. There is no send, sign or broadcast path in runtime modules. Real `pendingRelay` is still unknown, and every output is `executable:false`.

## 3. Review of the amendments (proposals, not implemented)

### 3.1 Exact stored-byte hashing (JOURNAL-V3-PROPOSAL)
- This is sound. The digest is SHA-256 of the exact `record.json` bytes, computed on one bounded buffer before parsing. Comparison and hashing never use `JSON.stringify`. Each sealed record is serialized exactly once, and those immutable bytes are reused for the hash, the stage, the installed record and the snapshot export. Classification compares raw bounded bytes. The schemas name the digest version. The required vectors cover property order, whitespace, trailing newline, stage round-trip and crash recovery installing identical bytes.
- **Stage base64.** The requirement for "strict round-trip decoding" is essential. [RAN] Node's `Buffer.from(s,'base64')` is lenient: `'QUJD\n'`, `'QUJD===!'` and an unpadded `'QUI'` all decode without error. See R13-1.

### 3.2 Re-sealing prohibition
- This is sound. A revision is never re-sealed, and a no-op returns the existing bytes. The first v3 supports no password change or re-encryption, and any later support must be a reviewed new-revision transition that appends the old digest and goes through the reviewed export. This resolves R12-3.

### 3.3 Source-version gating
- This is sound, and correctly conservative. An export-enabled source needs a new metadata schema that legacy PQ-16/PQ-17 readers reject, with rejection **tested through every old unlock and recovery entry point**. The design recognises that low-level guard tools may not read metadata, so a label alone is insufficient. Routing comes as a new reviewed baseline, not by editing pinned PQ-17 modules in place. This resolves R12-4 as a design requirement; nothing is implemented.

## 4. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R13-1 | Low — v3 precondition | JOURNAL-V3-PROPOSAL "canonical base64 … strict round-trip" | The proposal says "strict", but Node's default decoder accepts whitespace, trailing junk after padding, and missing padding ([RAN]). An implementation that relies on `Buffer.from` alone would accept many encodings of the same bytes, which breaks the stage's exact-byte guarantee. | Specify the exact check: match `^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==\|[A-Za-z0-9+/]{3}=)?$`, then decode, then require `decoded.toString('base64') === input`, then check the decoded length cap. Add vectors for newline, junk, missing padding and URL-safe alphabet. |
| R13-2 | Low — test gap | snapshot-classifier-tests | Only the first `refuseExportState()` call is exercised. No test creates a reserved artifact **during** the scan, between the first and second root enumeration, to prove the before-success check refuses. | Add a test that creates a `pq18-*` entry mid-scan, for example inside the signer-query callback or with a private-module wrapper (not by mutating shared exports, per R10-3). It should expect `unknown_pq18_artifact` and preserved bytes. |
| R13-3 | Info | reserved prefix | Only names whose ASCII lowercase starts with `pq18-` are reserved. Other unknown root entries are still ignored by design, because legacy sources may contain arbitrary files. A future writer must therefore keep every artifact under the `pq18-` prefix. | Add this rule explicitly to SNAPSHOT-EXPORT-DESIGN as a writer requirement. |
| R13-4 | Info | KDF cost | The cost is unchanged: 8 scrypt runs per scan and 16 per round (R8-4). The root enumeration adds up to 2 × 10,032 directory reads per scan in the worst case, which is negligible next to scrypt. | Keep it open. |

No correctness or safety bug was found in the implemented change.

Still open: R8-4, R8-6, R8-7, R9-5, R11-2 (v3 not implemented), R11-3, export writer and recovery, setup interruption, whole-store and coordinated rollback, execution lease, pending pool, inner SLH-DSA validation, custody, provider canonicality, physical durability, F3/F4/F5, R6-5/6/7, R7-4/5/6, and F02-06.

## 5. Smallest next disconnected step
**Write the v3 byte-level test vectors and helpers as pure, unwired code, before any format code.**
- A pure module with `digestStoredBytes(buf)` and `strictBase64Encode`/`strictBase64Decode` (R13-1), plus a vector file covering:
  - property order, whitespace and trailing newline giving distinct digests
  - non-canonical base64 rejected: newline, junk, missing padding, URL-safe alphabet
  - stage byte round-trip identity
- Add the mid-scan reserved-artifact test (R13-2).
None of this is wired into the store or scanner, there is no format change, and there is no writer. That gives the v3 implementation a reviewed byte foundation first.
