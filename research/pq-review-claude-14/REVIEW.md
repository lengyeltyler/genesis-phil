# Claude review 14 — standalone exact-byte helpers and the final root-guard test

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-11 UTC.
Branch `research/pq18-recovery-progress`, commit `68533db`. The working tree was clean apart from this new directory.
Scope: review only. Code and results were preserved. Tests ran in a disposable copy, which has been deleted. No live wallets, secrets, migration, signing, broadcasting or export writer.
**Not a production certification. v3, store and export integration, and all adoption, execution and physical-durability gates, remain open.**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (89 entries: pq-18 `.cjs`, `.md`, `exact-bytes-vectors.json`, `results/*.json`, `results/*.sha256`, and `../ROADMAP-STATUS.md`).
- **[RAN]**: executed by Claude.
- **[CODEX]**: reported by Codex and not reproduced.

## 0. Integrity
- [RAN] `results/current-revision-review.sha256`: 65/65 match, including `exact-bytes-vectors.json` and the roadmap. `results/source-sha256.json`: 36/36 match. The 30 pinned PQ-16/PQ-17 files: 30/30 match.
- [RAN] Against my review-13 manifest, 9 entries changed: ../ROADMAP-STATUS.md, CLAUDE-NEXT-REVIEW.md, JOURNAL-V3-PROPOSAL.md, README.md, SNAPSHOT-EXPORT-DESIGN.md, snapshot-classifier-tests.cjs, and results current-revision-review/snapshot-classifier-tests/source-sha256. New: REVIEW13-RESPONSE.md, exact-bytes.cjs, exact-bytes-tests.cjs, exact-bytes-vectors.json and results/exact-bytes-tests.json.
  - **Runtime `coordinator-evidence.cjs`, `sealed-journal-store.cjs`, `snapshot-classifier.cjs` and `journal-registration.cjs` are unchanged.**
- [RAN] All 13 original `results/*-tests.json` remain darwin records.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5; all thirteen suites)

| Suite | Codex | Claude | Class |
|---|---|---|---|
| exact-bytes-tests | 26 | **26 pass** | Pure helper and vectors |
| snapshot-classifier-tests | 26 | **26 pass** | Classifier and actual scanner; one private-load scanner instance |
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

**All 376 checks reproduce.**

## 2. Verified code facts

### 2.1 `exact-bytes.cjs` (16 lines, frozen exports `MAX_BYTES, digest, encode, decode`)
- **Buffer semantics** [CODE]: `digest` and `encode` require `Buffer.isBuffer`, so a string or a bare `Uint8Array` is refused ([RAN]). They hash or encode the bytes exactly as given, with no JSON handling. `decode` returns a fresh Buffer ([RAN]: mutating a result doesn't affect later decodes).
- **Bounds** [CODE]: the limit must be a safe integer in [0, 512 KiB]. Encoded length is bounded *before* the regex (≤ 4·ceil(max/3)), and decoded length is checked after decoding. [RAN]: exact maximum accepted, max+1 refused for digest, encode and decode; a decoded limit below the encoded length is refused.
- **Full-string pattern** [CODE]: `^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?(?![\s\S])`. The negative lookahead rejects any trailing character, including a trailing newline.
- **Canonicality and pad bits** [CODE]: decode and require `toString('base64') === input`. [RAN] probes: `QUJ=` (nonzero pad bits) is rejected and `QUI=` accepted; a lone surrogate is rejected; fullwidth letters are rejected.
- **Independent vectors** [RAN]: I recomputed all 9 valid vectors with Python `hashlib`/`base64`, and all match. For each of the 12 invalid strings, Python's strict decoder either rejects it or produces bytes whose canonical re-encoding differs, so **none is a canonical encoding**. Key order, a space and a trailing newline give 4 distinct digests.
- **Empty input** [CODE]: empty is valid at the primitive level (digest `e3b0…b855`, encode `""`). The docs correctly say a future journal parser must reject empty envelopes.
- **No format API** [CODE]: there is no parse, store, stage, file or network function.

### 2.2 Isolation
- [RAN] grep: only `exact-bytes-tests.cjs` imports `exact-bytes.cjs`. The store, scanner, classifier and registration do not.

### 2.3 Mid-scan root-guard test (R13-2)
- [CODE] It compiles a **private** `Module` instance of `coordinator-evidence.cjs`, whose `require` substitutes only:
  - `node:fs`, as a spread copy whose wrapped `opendirSync` counts root walks
  - `./sealed-journal-store.cjs`, as a frozen spread copy whose `open` writes `pq18-mid-scan.tmp` on the first store open
  Every other `require` goes through `Module.createRequire(filename)`, which returns the shared modules unmodified. **No shared exports are changed.**
- [CODE] The artifact is written after root walk 1 (`roots===1` asserted) while `service.lock` exists. The test then requires `roots===2` and `unknown_pq18_artifact`. Since `artifactReason` is set only inside `refuseExportState()`, this proves that the **second** enumeration, the one before success, refused. The artifact is preserved and the locks are released.
- [RAN] Passes.

## 3. Proposal updates (documentation only)
- The strict-base64 contract in JOURNAL-V3-PROPOSAL now matches the helper exactly. It states that Node's decoder alone is insufficient and that a future parser must reject empty envelopes. This resolves R13-1 at the primitive level.
- SNAPSHOT-EXPORT-DESIGN now requires every new export artifact to sit under the `pq18-` namespace, and requires a test that each one is visible to the forward-compatibility guard. The existing `recovery.guard`/`service.lock` names are explicitly separated. This resolves R13-3.

## 4. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R14-1 | Low — future-integration precondition | exact-bytes `digest`/`encode` | Neither function copies its input. [RAN] Changing a caller's Buffer after `digest` changes the bytes that a later `encode` or write would use, so the digest no longer describes what is written. The proposal's "serialize exactly once and keep that immutable byte buffer" therefore relies entirely on the future writer. | The v3 writer should take one private copy (`Buffer.from(bytes)`) at serialization, never hand it to callers, and derive the digest, stage base64, installed file and export from that single copy. Alternatively, add a helper returning `{bytes: copy, digest, base64}` together. Test that a caller's mutation after the call cannot change the result. |
| R14-2 | Info | exact-bytes `MAX_BYTES` | The 512 KiB cap equals the current per-record envelope cap, so a staged record decodes per field within the 3 MiB stage. If v3 records grow (ancestor array, metadata), the helper cap and the record cap must change together. | Derive both from one shared constant when v3 is implemented. |
| R14-3 | Info | KDF | The cost is unchanged: 8 scrypt runs per scan and 16 per round (R8-4). | Keep it open. |

No correctness or safety bug was found. The new code is standalone and unwired, and the runtime is unchanged.

Still open: R8-4, R8-6, R8-7, R9-5, R11-2 (v3 implementation), R11-3, export writer and recovery, setup interruption, whole-store and coordinated rollback, execution lease, pending pool, inner SLH-DSA validation, custody, provider canonicality, physical durability, F3/F4/F5, R6-5/6/7, R7-4/5/6, and F02-06.

## 5. Smallest next disconnected step
**A standalone, unwired v3 record codec built on `exact-bytes`.**
- A pure module that serializes a v3 record **once** into a private Buffer and returns `{bytes, digest, base64}` from that single copy (R14-1).
- It parses and validates `ancestorEnvelopeHashes`: exact length `revision−1`, lowercase hex, `previousHash` equal to the last entry, at most 63 entries.
- It checks the r→r+1 prefix-and-append transition on **raw bytes** (the old record's exact-byte digest is appended).
- It classifies `current`, `export_pending`, `snapshot_ahead` and `snapshot_diverged` from raw bytes, as the proposal specifies.
- Vectors for revision 1 and 64, forks, a removed entry, and wrong order or length.
No store, scanner or format wiring; disposable fixtures only.
