# Claude review 16 — v3 domain separation and in-memory journal stages

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-12 UTC.
- **GitHub HEAD** (`research/pq18-recovery-progress`): `324d76368e40b294af8a59a58c2f17e64d9417b9`, parent `d9ab6de241c9b006455ac8c3d4628e2dbdfb457f`. Reviewed from a fresh disposable clone.
- **Local HEAD** of the older Mac checkout reachable here: `68533dbf2efd3bf673f5295b2baa211dcf9a4a18`. It is stale and left untouched, except that this new review directory sits beside reviews 14 and 15, all untracked.
- **Test copy:** a disposable Linux copy whose 131 `.cjs` files hash identically to `324d763` (aggregate `b9364b81…bd00`), with PQ-01/PQ-07 node_modules linked read-only.
Scope: review only. No live wallets, real credentials, migration, signing service, broadcasting, storage adoption or export writer.
**Not a production certification. Storage, scanner, export, legacy recovery routing, execution and physical-durability gates remain open.**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (98 entries computed from `324d763`; file sha256 `c319b8d0…f275`).
- **[RAN]**: executed by Claude.
- **[CODEX]**: reported by Codex and not reproduced.

## 0. Integrity and delta
- [RAN] From `pq-18`: `results/current-revision-review.sha256` 75/75 match. From `research`: `results/source-sha256.json` 41/41 match. The 30 PQ-16/PQ-17 baseline modules: 30/30 match.
- [RAN] Against `../pq-review-claude-15/pq18-reviewed.sha256` (written against `d9ab6de`), 10 entries changed: ../ROADMAP-STATUS.md, CLAUDE-NEXT-REVIEW.md, JOURNAL-V3-PROPOSAL.md, README.md, SNAPSHOT-EXPORT-DESIGN.md, journal-v3-codec.cjs, journal-v3-codec-tests.cjs, and results current-revision-review/journal-v3-codec-tests/source-sha256. New: REVIEW15-RESPONSE.md, journal-v3-envelope.cjs, journal-v3-stage.cjs, journal-v3-stage-tests.cjs and results/journal-v3-stage-tests.json.
- [RAN] My five review-15 files in the commit are **byte-identical** to my originals. The review-15 probe (old shared AAD) is preserved unchanged; this review uses a separate `claude16-probe.cjs`.
- [CODE] **No runtime import:** only `journal-v3-codec`, `journal-v3-stage` and their two test files import the v3 modules. The store, scanner, classifier, registration and export code don't. `journal-v3-envelope` imports only `node:assert`, `node:crypto`, `signer-codec.canonical` and `exact-bytes`. There are no file, network or signing APIs.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5, `/bin/ps` available)

| Suite | Recorded | Claude rerun | Class |
|---|---|---|---|
| journal-v3-stage-tests | 21 (Codex Mac) | **21 pass** | In-memory stage; actual collector over synthetic provider; labelled malformed authenticated fixtures |
| journal-v3-codec-tests | 36 (Mac) | **36 pass** | Codec on synthetic chain |
| exact-bytes-tests | 26 (Mac) | **26 pass** | Pure helper |
| tests (observation/model) | 66 (Mac) | **66 pass** | Actual collector/model |
| snapshot-classifier-tests | 26 (prior) | **26 pass** | Actual scanner |
| evidence-tests | 33 (prior) | **33 pass** | Actual scanner |
| store-identity-tests | 13 (prior) | **13 pass** | Actual scanner |
| sealed-crash-tests | 4 (prior) | **4 pass** | Real child exits |
| assembler-tests | 32 (prior) | **32 pass** | Actual acquisition; pending unknown, so no ready plan |
| sealed-journal-tests | 36 (prior) | **36 pass** | Actual collector/scanner/assembler |
| assembler-flow-tests | 14 (prior) | **14 pass** | **Synthetic ready flow: private stand-ins with a fabricated clear pool, not actual acquisition** |
| inclusion-tests | 32 (prior) | **32 pass** | Pure transitions |
| authority-tests | 13 (prior) | **13 pass** | Disposable registration |
| plan-tests | 54 (prior) | **54 pass** | Plan store |
| plan-crash-tests | 27 (prior) | **27 pass** | Real child exits, one SIGKILL |

**Actual reruns: all 433 checks across 15 suites pass on `324d763`.** That includes the 284 Codex could only carry forward as prior results. Codex's 149 fresh Mac checks are listed separately.

## 2. Verified facts

### 2.1 AAD and domain separation (R15-3)
- [CODE] AAD = UTF-8 of compact `JSON.stringify(["Phil.PQ18.Encrypted.v3", type, sha256(canonical(scope)), storeId])`, where `type` is the outer schema fixed by the calling codec (`…SealedJournal.v3` or `…SealedJournalStage.v3`). The inner `encrypted.schema` must be `Phil.PQ18.Encrypted.v3`. KDF: scrypt N=32768, r=8, p=1, 32-byte output; 16-byte salt, 12-byte IV, 16-byte tag, all lowercase hex. The key and plaintext buffers are zeroed in `finally`.
- [RAN] **Independent derivation:** I built the same AAD in Python, using my own canonical JSON, for a nested, reordered test scope. It is byte-identical to the JS value. Decrypting a real record **by hand** with that literal AAD succeeds. The PQ-16 AAD fails, the stage-type AAD fails, and a whitespace-variant AAD fails.
- [RAN] Relabeling record and stage types in either direction fails authentication. A PQ-16 envelope relabeled as v3 fails, and a v3 inner object fed to the PQ-16 `unseal` fails. A different `storeId` or `operationId` fails for both types. Reordering scope keys keeps the AAD.

### 2.2 Size limits (R15-1)
[RAN] Derived independently in Python and identical to the module constants:

| Quantity | Formula | Value |
|---|---|---|
| H(record) | compact outer JSON with empty ciphertext | 218 |
| H(stage) | same, stage schema | 223 |
| Record plaintext cap | floor((524,288 − 218)/2) | **262,035** |
| Stage plaintext P | 24 + 2·4·ceil(524,288/3) | **1,398,128** |
| Stage wire cap | 223 + 2P | **2,796,479** (349,249 under 3 MiB) |

[RAN, Codex tests] An exact-maximum stage succeeds and one byte over fails before parsing. Stage plaintext exactly at the bound succeeds and one byte over fails. Record plaintext exactly at `RECORD_PLAIN` gives exactly 524,288 bytes, and one byte over fails. A 2 MiB export stage remains blocked in the docs, which is correct.

### 2.3 Strict encoding and duplicate fields
- [CODE] The member-count guard is now derived from the field lists: 2 outer + 5 inner gives 7 colons, so 8 parts. Backslashes are refused. Salt, IV and tag have fixed lengths; ciphertext must be non-empty, even, at most 2·maxPlain, and all lowercase hex. Stage plaintext must equal `JSON.stringify({before, after})` exactly, so field order, whitespace and duplicates are fixed.
- [RAN probe] An upper-case tag, short IV, odd or empty ciphertext, non-hex salt and a numeric value are all refused **before key derivation**.
- [RAN, Codex tests] Escaped outer names, duplicate inner members, and in staged base64: non-zero pad bits, missing padding, a trailing newline and empty data are all refused.

### 2.4 Private bytes, immediate parent, transition revalidation, reseal
- [CODE] `stage.decode` copies its input, unseals it, strictly decodes both images into private copies, requires `before.equals(current)` byte for byte, and then **re-runs `checkTransition`** even though the stage authenticated. The getters return copies. `build` calls `checkTransition` before sealing.
- [RAN] Mutating the input, the current buffer or the getter results changes nothing.
- [RAN] A wrong current parent is refused. A wrong parent digest is refused on both build and decode. A reseal-only child is refused on both paths. A stage carrying a record from another store, a same-revision before/after, a reversed pair, and decoding under another store's context are all refused (probe).

### 2.5 Longer gaps versus adjacent proof
[RAN] `classify(third, before)` is `export_pending`, but `build(before, third)` and a decode of a stage carrying `third` are both refused as nonconsecutive. Stages accept **only** adjacent, verified transitions. Longer-gap labels stay diagnostic, as documented.

## 3. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R16-1 | Low — input to the next design | journal-v3-stage `decode` | `decode` accepts only `current == before`. After an interrupted install, the store may already hold `after` (install done, stage not cleared), or neither image. Today both cases fail as "parent mismatch", so a future recovery couldn't tell *completed* from *foreign*. | In the next in-memory decision model, classify (stage, current) explicitly: `current == before` → roll forward is eligible; `current == after` → clear the stage only; neither → preserve and refuse. Test each with authenticated stages. |
| R16-2 | Low — cost | v3 envelope | Each stage `build` or `decode` costs **3** scrypt derivations (probe), and each record read costs 1. Add the existing runtime cost (8 per scan) and per-operation recovery and scans grow quickly. | Keep it open with R8-4. When storage is designed, consider deriving one session key with HKDF subkeys per type, a format decision best made before any v3 adoption. |
| R16-3 | Info | AAD canonical scope | `canonical` sorts keys by JS UTF-16 code units. Other languages sort by code point, which differs only for astral-plane keys. Today's scope keys are fixed ASCII. | State "UTF-16 code-unit order" in the spec (the proposal says "JS default string order"), and add one non-ASCII-key vector if scopes ever carry user-supplied keys. |
| R16-4 | Info | envelope `unseal` | Plaintext from `decipher.update` exists before `final()` authenticates, but it is not parsed or used until afterwards, and it is zeroed in `finally`. Parsed JS strings can't be zeroed (documented). | None. Keep the update/final/parse ordering under test. |

No correctness or safety bug was found. R15-1, R15-3 and R15-4 are resolved for the isolated v3 experiment. R15-2 is enforced, since stages are adjacent-only.

Still open: the runtime shared PQ-16 AAD (v2), R8-4 cost, R8-7, R9-5, R11-3, the export writer and the 2 MiB export sizing, setup and recovery interruption, source-version refusal and single recovery dispatch, quotas, whole-store and coordinated rollback, malicious password holders, provider canonicality, inner SLH-DSA signatures, account dependencies, execution lease, custody, reboot and power loss, F3/F4/F5, R6-5/6/7, R7-4/5/6, and F02-06.

## 4. Smallest next disconnected step
**A pure, in-memory decision model for interrupted installation (R16-1).**
- `assessInstall(stageBytes, currentBytes, context)` returns one of:
  - `roll_forward_eligible` (current = before, transition valid)
  - `already_installed_clear_stage` (current = after)
  - `foreign_preserve` (neither, or the stage fails authentication)
  - `invalid_stage`
- No disk, no installation, no replay authority.
- Vectors for each state, and for a stage made stale because the store advanced past `after`.
