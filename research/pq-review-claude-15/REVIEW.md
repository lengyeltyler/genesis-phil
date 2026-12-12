# Claude review 15 — disconnected v3 journal codec

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-12 UTC.
**Reviewed commit:** `d9ab6de241c9b006455ac8c3d4628e2dbdfb457f` on GitHub `research/pq18-recovery-progress` (parent `68533db`).
**Important:** the Mac checkout reachable from this session is still at `68533db` and does not contain the codec. I reviewed the pushed commit from a fresh disposable clone. The two new runnable files were moved into a disposable Linux copy and hash-checked there, and all 128 `.cjs` files in that copy match the commit byte for byte. Nothing in your checkout or `.git` was changed except this new, uncommitted review directory.
Scope: review only. No live wallets, real secrets, migration, signing service, broadcasts or export writer.
**Not a production certification. Storage, scanner, export, legacy recovery routing, execution and physical-validation gates remain open.**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (93 entries, computed from `d9ab6de`; file sha256 `1561c169…dcaa`).
- **[RAN]**: executed by Claude.
- **[CODEX]**: reported by Codex and not reproduced.

## 0. Integrity and delta
- [RAN] From `pq-18`: `results/current-revision-review.sha256` 70/70 match. From `research`: `results/source-sha256.json` 38/38 match. The 30 PQ-16/PQ-17 baseline modules: 30/30 match.
- [RAN] Against `../pq-review-claude-14/pq18-reviewed.sha256` (written against `68533db`), 6 entries changed: ../ROADMAP-STATUS.md, CLAUDE-NEXT-REVIEW.md, JOURNAL-V3-PROPOSAL.md, README.md, results/current-revision-review.sha256 and results/source-sha256.json. New: REVIEW14-RESPONSE.md, journal-v3-codec.cjs, journal-v3-codec-tests.cjs and results/journal-v3-codec-tests.json. `git diff --name-only 68533db d9ab6de` agrees, and also lists ROADMAP.md and my review-14 files. **My three review-14 files in the commit are byte-identical to my originals.**
- [CODE] **No runtime import:** only `journal-v3-codec-tests.cjs` requires the codec. The codec itself imports only `node:assert`, `node:util`, `exact-bytes`, PQ-16 `storage` (seal/unseal) and `inclusion-journal`. There is no store, stage, scanner, registration, export, file or network API. Runtime store, scanner, classifier and registration files are unchanged.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5; `/bin/ps` works here)

| Suite | Recorded | Claude rerun | Class |
|---|---|---|---|
| journal-v3-codec-tests | 35 (Codex Mac) | **35 pass** | Codec on synthetic chain; actual collector over synthetic MPT provider; labelled malformed fixtures |
| exact-bytes-tests | 26 (Mac) | **26 pass** | Pure helper and vectors |
| tests (observation/model) | 66 (Mac) | **66 pass** | Actual collector/model |
| snapshot-classifier-tests | 26 (prior) | **26 pass** | Actual scanner |
| evidence-tests | 33 (prior) | **33 pass** | Actual scanner |
| store-identity-tests | 13 (prior) | **13 pass** | Actual scanner |
| sealed-crash-tests | 4 (prior) | **4 pass** | Real child exits |
| assembler-tests | 32 (prior) | **32 pass** | Actual acquisition; pending unknown, so no ready plan |
| sealed-journal-tests | 36 (prior) | **36 pass** | Actual collector/scanner/assembler |
| assembler-flow-tests | 14 (prior) | **14 pass** | **Private stand-ins with a fabricated clear pool, not actual acquisition** |
| inclusion-tests | 32 (prior) | **32 pass** | Pure transitions |
| authority-tests | 13 (prior) | **13 pass** | Disposable registration |
| plan-tests | 54 (prior) | **54 pass** | Plan store |
| plan-crash-tests | 27 (prior) | **27 pass** | Real child exits, one SIGKILL |

**Actual reruns: all 411 checks across 14 suites pass on current code.** That includes the 284 Codex could only carry forward as prior results because of the `/bin/ps` EPERM restriction on the Mac. The EPERM, and the assembler-flow failure at initial evidence acquisition, are environmental (process-identity inspection is blocked there), not code defects. Recorded totals and Codex's fresh Mac counts are listed separately above.

## 2. Codec facts and independent probes
My probe is `claude15-probe.cjs`, with output in `claude15-probe-results.json`. It uses its own chain-building strategy, a different `authorityStoreId`, and the actual collector.

- **Private byte ownership** [CODE/RAN]: `capture` requires a non-empty Buffer ≤ `MAX_BYTES`, copies it into `Buffer.alloc` (not pooled), and computes digest and base64 from that owned copy. The `bytes` getter returns a fresh copy every time. The result object is frozen. [RAN] Mutating the caller's input or a returned Buffer cannot change the digest or base64. This resolves R14-1 inside the codec.
- **Exact SHA-256 and base64** [RAN]: I recomputed the SHA-256 of every ancestor independently. Across 63 links, all 2,016 ancestor positions match the digest of the exact stored bytes, with 0 mismatches.
- **Strict input bounds and parsing** [CODE]: input is ≤512 KiB and non-empty. Decoding is fatal UTF-8 with BOM kept, so `JSON.parse` refuses a BOM. The outer and `encrypted` objects must have exact keys and string values. There is a literal-ASCII guard: no `\` anywhere and exactly 7 colons, which refuses escaped aliases and duplicate members. That guard is correct for this fixed schema, because the schema strings and hex values contain no colons.
- **Authenticated scope and identity** [CODE]: the record has exact keys, schema `SealedJournalRecord.v3`, `storeId` and `scope` deep-equal to the context, and an inner `I.validate`. [RAN, Codex tests] Wrong scope or identity, a v2 record schema and a v2 outer schema are all `foreign_or_invalid`.
- **History structure** [CODE]: revision is an integer in 1..64. `ancestorEnvelopeHashes.length === revision−1`, all lowercase 64-hex with no duplicates, and `previousHash === last` (or null at revision 1).
- **Original transaction and retained inclusion** [CODE]: these are checked in `checkTransition` and in every classify comparison.
- **Revisions 1–64** [RAN]: all 63 adjacent `checkTransition`s are accepted. 6 of 6 non-adjacent, equal or reversed pairs are refused. Pairwise `classify` with current ∈ {1, 2, 33, 63, 64} against every snapshot 1..64 gives **320 pairs, 0 mismatches** (`current`, `export_pending` or `snapshot_ahead` as expected).
- **No-op at capacity** [RAN, Codex test]: an unchanged observation at revision 64 returns the identical bytes. A change at revision 64 refuses with a capacity error.
- **Malformed histories and prefix order** [RAN, Codex tests]: removed, extra, duplicate, hole, uppercase or short entries, a wrong previous hash, revision 0, 3.5 or 65, wrong scope or identity, a legacy schema, and a reordered prefix behind a matching immediate digest are all refused.
- **Forks in both directions** [RAN]: same-revision reseals, older and newer forked records are `snapshot_diverged`.
- **Raw whitespace changes** [RAN]: at revisions 1, 33 and 64, a leading-space variant is a valid envelope and `current` against itself, but `snapshot_diverged` against the true record at the same revision, `snapshot_diverged` in both directions against the true head, and refused as a transition parent.

### Adjacent reseal refusal versus legitimate recurrence
[RAN] In a genuine chain, adjacent records always differ, because `advance` returns the existing bytes on a no-op. So the classify rule "adjacent identical journal means diverged" produces no false positive. In my chain, genuine recurrences occur only at even distances 2, 4, …, 12, and all classify correctly.
[RAN] A forged revision 7 that reuses revision 5's journal on genuine ancestry classifies as `snapshot_ahead` against revisions 5 and 6. That forgery needs the session password, which is out of scope. The heuristic catches only an *adjacent* reseal.

### Structural history checks versus two endpoints
[RAN] With only two endpoints, the codec can check the indexed digest and the older record's own prefix. It **cannot** verify intermediate entries. A forged revision 6 whose third ancestor digest is fabricated classifies as `snapshot_ahead` against the genuine revision 2 (and `export_pending` in reverse). It is detected only by an endpoint that covers the forged index (revision 4 gives `snapshot_diverged`), or by the adjacent `checkTransition` (5→6 refused). Codex's documentation states this. The consequence is in R15-2.

## 3. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R15-1 | **Low — adoption precondition (sizing)** | SNAPSHOT-EXPORT-DESIGN (2 MiB export stage); JOURNAL-V3-PROPOSAL (stage); codec `MAX_BYTES` | PQ-16 seal hex-encodes ciphertext, which doubles the size. (a) A 512 KiB sealed envelope therefore holds only about **256 KiB of plaintext**, while `inclusion-journal` accepts journals up to 2 MiB. Larger journals fail closed at `create`, but the real cap is undocumented. (b) Two maximum records in base64 take 1,398,104 bytes. **Sealed** inside a stage that becomes **2,796,208** bytes, which exceeds the proposed 2 MiB export stage (2,097,152) and leaves under 0.35 MiB of headroom in the 3 MiB journal stage. (Today's synthetic revision-64 envelope is about 24 KB.) | State every cap in both plaintext and encoded terms. Size stages from `2 × 4·ceil(MAX/3) × (sealed ? 2 : 1) + bindings`, or carry the exact envelope base64 *outside* the sealed stage body, bound by an authenticated digest. Add a maximum-size stage vector. |
| R15-2 | Low — design guard for any writer | codec `classify` | Beyond distance 1, `export_pending` and `snapshot_ahead` mean "prefix-consistent at the endpoints", **not** "verified chain". Absent intermediate envelopes can be fabricated by a password holder without detection. | The export review should accept only (i) the immediate parent, verified by `checkTransition`, or (ii) a distance > 1 labelled prefix-consistent-only. Alternatively, retain or verify every intermediate envelope (≤64) when building the stage. Document which one a writer relies on. |
| R15-3 | Low — timing of a known issue | codec reuses PQ-16 `seal` (fixed AAD `Phil.PQ16.EncryptedRecord.v1`) | Type separation still relies on the inner exact-key schema (verified). v3 is a new format with no migration, which makes it the cheapest moment to bind the domain into the AAD: record type, scope hash and store identity (R8-6). Changing the AAD after v3 is adopted would be yet another format break. | Decide on the AAD domain before any v3 storage code, and add a cross-type substitution vector (a v3 record plaintext under a PQ-16 type and vice versa). |
| R15-4 | Info | codec outer guard | The colon count (`=== 8` parts) and the no-backslash rule are exact for the current envelope fields. Any added outer or `encrypted` field silently changes the count. | Derive the expected count from the schema constant, or parse with a duplicate-key-detecting tokenizer. Keep the duplicate and escape tests. |
| R15-5 | Info — process | checkout state | The Mac checkout reachable here is still at `68533db`, while GitHub is at `d9ab6de`. Codex's response says both pointed to `68533db` *before* editing, so the codec was committed from somewhere other than this checkout, or this checkout was reset afterwards. | Confirm which checkout produced `d9ab6de`, and fast-forward the shared checkout before the next review. |

No correctness or safety bug was found in the codec. The R14-1 ownership issue is resolved within the codec.

Still open: R8-4, R8-6 (see R15-3), R8-7, R9-5, R11-3, export writer and recovery, setup interruption, source-version refusal and single recovery dispatch, quotas, whole-store and coordinated rollback, malicious password holders, provider canonicality, inner SLH-DSA signatures, account-wide dependencies, execution lease, custody, physical isolation, reboot/power loss, F3/F4/F5, R6-5/6/7, R7-4/5/6, and F02-06.

## 4. Smallest next disconnected step
**A pure before/after stage round-trip codec, with R15-1 and R15-3 settled first as written decisions.**
- Decide the v3 AAD domain (R15-3) and the stage size formula (R15-1).
- Then a pure function builds a stage object carrying the exact before and after envelope bytes (strict base64 via `exact-bytes`). It strictly decodes them back to identical bytes and runs `checkTransition` on the decoded bytes.
- Vectors: a maximum-size stage at the formula bound, one byte over, non-canonical base64, a stage whose before is not the current parent, and a reseal-only after.
No files, store, scanner or export wiring; disposable data only.
