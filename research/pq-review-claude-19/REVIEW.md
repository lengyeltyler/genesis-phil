# Claude review 19 — exact in-memory evidence rechecks (`snapshotEvidence`, `recheck`)

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-12 UTC.
- **GitHub HEAD** (`research/pq18-recovery-progress`): `72a9d5dbea8d5373b465eb87fe36314fe524d234`, parent `37a22a8937819be2eb44b3898954538f1661d7b9`. Reviewed from a fresh disposable clone.
- **Local HEAD** of the stale Mac checkout reachable here: `68533dbf2efd3bf673f5295b2baa211dcf9a4a18`. It is untouched, except that this new review directory sits untracked beside reviews 14–18.
- **Test copy:** a disposable Linux copy whose 131 `.cjs` files hash identically to `72a9d5d` (aggregate `16d0c1ba…14cb`).
Scope: review only. Originals and probes preserved. No live wallet, real credentials, migration, signing service, broadcasting, disk installation or export writer.
**Not a production certification. Execution and physical-validation gates remain open.**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (101 entries from `72a9d5d`; file sha256 `69e755cd…2e6e`).
- **[RAN]**: executed by Claude.
- **[CODEX]**: reported by Codex and not reproduced.

## 0. Integrity and delta
- [RAN] From `pq-18`: `results/current-revision-review.sha256` 78/78 match. From `research`: `results/source-sha256.json` 41/41 match. The 30 baseline PQ-16/PQ-17 modules: 30/30 match.
- [RAN] Against `../pq-review-claude-18/pq18-reviewed.sha256` (from `37a22a8`), 9 entries changed: ../ROADMAP-STATUS.md, CLAUDE-NEXT-REVIEW.md, JOURNAL-V3-PROPOSAL.md, README.md, journal-v3-stage.cjs, journal-v3-stage-tests.cjs, and results current-revision-review/journal-v3-stage-tests/source-sha256. New: REVIEW18-RESPONSE.md. **The codec and envelope modules are unchanged.**
- [RAN] My five review-18 files in the commit are byte-identical to my originals.
- [CODE] **No runtime import:** only the v3 codec and stage modules and their tests import v3 code.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5, process identity inspection working)

| Suite | Recorded | Claude rerun | Class |
|---|---|---|---|
| journal-v3-stage-tests | 75 (Codex Mac) | **75 pass** | In-memory stage, assessment, temp matrix and evidence rechecks |
| journal-v3-codec-tests | 36 (Mac) | **36 pass** | Codec |
| exact-bytes-tests | 26 (Mac) | **26 pass** | Pure helper |
| tests (observation/model) | 66 (Mac) | **66 pass** | Actual collector/model |
| snapshot-classifier, evidence, store-identity | 26/33/13 (prior) | **pass** | Actual scanner |
| sealed-crash-tests | 4 (prior) | **4 pass** | Real child exits |
| assembler-tests | 32 (prior) | **32 pass** | Actual acquisition; pending unknown, so no ready plan |
| sealed-journal-tests | 36 (prior) | **36 pass** | Actual collector/scanner/assembler |
| assembler-flow-tests | 14 (prior) | **14 pass** | **Synthetic ready flow: private stand-ins with a fabricated clear pool, not actual evidence** |
| inclusion, authority, plan, plan-crash | 32/13/54/27 (prior) | **pass** | As before |

**Actual reruns: all 487 checks across 15 suites pass on `72a9d5d`.** Codex's 203 fresh Mac checks and 284 prior results are shown separately above.

## 2. Verified facts (`journal-v3-stage.cjs`)
- [CODE] `observation()` maps `null` to `null`, a bounded non-empty Buffer to a private copy, and anything else to `undefined`. `describe()` is shared by `assessWithTemp` and `snapshotEvidence`: temp `null` gives `absent`, an exact child gives `after`, and anything else gives `inconsistent`; current `null` gives `missing`, an empty or unreadable value gives `unreadable`, and otherwise `relationToChild`.
- [CODE] `snapshotEvidence`:
  - It asserts that every input is a Buffer within its limit (stage ≤ `STAGE_BYTES` = 2,796,479, others ≤ 524,288) or explicit `null`; otherwise it **throws**.
  - It privately copies the inputs and hashes the **exact** bytes. Empty is present, with its own digest.
  - It validates the stage once. On failure it returns `invalid_stage` with `before`/`after` digests `null`, while keeping the stage/current/temp digests.
  - It returns a deeply frozen `{label, currentRelation, tempRelation, digests:{stage, current, temp, before, after}}`.
- [CODE] `recheck`:
  - Unsupported inputs short-circuit to `stale` with the input names.
  - Otherwise it takes a fresh snapshot and lists changed digests in order (stage, current, temp, before, after), then changed diagnostics.
  - **If the fresh result is `invalid_stage` and nothing else changed, it adds `invalid_stage`, so repeated invalid observations can never be `unchanged`.**
  - It returns a frozen `{status, changed}`.

### Independent probe ([RAN], `claude19-probe.cjs`; maximum-size parent and child)
- **Digests:** I built a stage from two 524,288-byte records, giving a **2,796,479-byte stage, exactly `STAGE_BYTES`**. I wrote the five inputs to files and hashed them with the system `sha256sum` and Python `hashlib`: **all five match** the snapshot digests (`independent-digests.txt`). Because the "before" and "after" files are my own input images, this also confirms the decoded images equal the inputs byte for byte. The result is deeply frozen.
- **`recheck` results:**

  | Change | Result |
  |---|---|
  | identical inputs | `unchanged` |
  | a distinct stage carrying the same records | `stale:stage` (before and after unchanged) |
  | one-byte change in current | `stale:current,label,currentRelation` |
  | current → child | `stale:current,label,currentRelation` |
  | temp null → empty | `stale:temp,label,tempRelation` |
  | temp absent → child | `stale:temp,tempRelation` (roll-forward label unchanged) |
  | temp child → torn | `stale:temp,label,tempRelation` |
  | **two sealings of the same adjacent descendant** | identical diagnostics (`adjacent_descendant_of_after`), but recheck gives `stale:current`, which resolves R18-1 |
  | `Uint8Array` current | `stale:current` |
  | `undefined` temp | `stale:temp` |
  | oversized stage | `stale:stage` |
  | changed context (store ID) | `stale:before,after,label,currentRelation,tempRelation` |
  | damaged stage | `stale:stage,before,after,…` |
  | **the same damaged inputs against their own invalid review** | **`stale:invalid_stage`** |
  | `null` review | everything stale |

- **Refusals:** `snapshotEvidence` throws for a `Uint8Array`, `undefined`, a string or an oversized current.
- **Mutation:** changing the inputs after a snapshot leaves the review untouched. A recheck after the mutation gives `stale:current,…`.
- **Trust in the review:** a **hand-made review object** copying fresh values gives `unchanged`. That is expected and documented: `recheck` authenticates nothing about the review (R19-1).
- **Compatibility:**
  - `decode` accepts the parent and refuses the child.
  - `assessInstall` returns the four strings (roll-forward, installed, preserve, preserve).
  - `assessWithTemp` cells are unchanged from my review-18 matrix: parent/absent, parent/child, child/child and child/absent stay positive; descendant and missing preserve; an empty temp is `inconsistent`.
- **KDF counts:**

  | Path | scrypt runs |
  |---|---|
  | Snapshot or recheck, exact parent | 3 |
  | Snapshot or recheck, authenticated descendant | 5 |
  | Recheck of a damaged stage | 1 |
  | Recheck with an unsupported input | 0 |

  A review plus one recheck therefore costs 6–10 derivations.

No result carries cleanup or replay authority. All outputs are labels, relations, digests and status strings [CODE].

## 3. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R19-1 | Low — boundary for any future use | `recheck(review, …)` | The supplied review is trusted completely. Any object with matching fields gives `unchanged` (probe). That is fine while the review lives only in process memory, but a review persisted, passed between processes or shown to an operator could be forged or replaced. | Keep reviews in-process only for now. Before any locked recovery, either seal the review under its own v3 domain type (bound to scope hash, store ID, schema versions and a fresh nonce), or recompute it under the same lock instead of accepting it as input. |
| R19-2 | Info | review contents | The review records no context fingerprint. A changed context shows up only indirectly, as an invalid stage (`before,after,label,…`). | Add `contextDigest = sha256(canonical({scopeHash, storeId, envelope/record/stage schema versions}))` and compare it first, so a context change is named directly. |
| R19-3 | Info | `recheck` semantics | Change-and-restore between two observations (A→B→A) is undetectable, and `unchanged` says nothing about elapsed time (documented). | The future lock-bound procedure must hold locks across observe → decide → act, not rely on recheck alone. |
| R19-4 | Info — cost | KDF | A review plus a recheck is 6–10 scrypt runs (R8-4 / R16-2 / R18-2). | Keep it in the KDF decision. |

No correctness or safety bug was found. R18-1 is resolved (exact digests separate equal relations), R18-2 is documented, R18-3 is implemented (explicit `null` versus empty; unsupported inputs are refused or stale), and R18-4 is unchanged.

## 4. What a future locked recovery review would need before filesystem adoption
1. **Authority and identity.** The source authority marker, journal registration (v2 with `storeId`), store metadata identity, and a context digest (R19-2). All must be checked under the source guard and service locks, then the store guard and journal locks, in the established order.
2. **Complete inventory.** Exact listings of the store directory, the source `pq18-*` namespace and the registry and snapshot directories, with any unknown artifact refused. Each file should be opened without following symlinks and type-checked. ENOENT maps to `null`; every other error is unavailable (R18-3).
3. **Exact evidence.** Stage, current and temp digests, plus before and after digests from the verified pair, and the exported snapshot digest and its classification.
4. **Lock-scope continuity.** The observation, decision and any action happen under one continuous lock hold, with a recheck immediately before each durable step. Reviews are never accepted from outside the lock scope (R19-1, R19-3).
5. **Owner and liveness evidence.** Lock owner records and PQ-17 classification for any stale-lock path, using one recovery dispatcher (R11-5 / R12-4).
6. **Durability evidence.** Directory fsync results, and the planned crash tests at every boundary. Physical power-loss and reboot testing remains a separate gate.
7. **Explicit confirmation.** A hash-bound confirmation string covering the exact review digests. Nothing is cleaned up automatically.

## 5. Smallest next disconnected step
**Context binding plus an in-memory "locked session" model.** Still pure, with no filesystem.
- Add `contextDigest` to `snapshotEvidence` and `recheck` (R19-2).
- Model a session object that captures evidence once and permits only `recheck` against that held snapshot, refusing any externally supplied review (R19-1). It should expose a single `decide()` that returns the label only when `recheck` is `unchanged`, otherwise `stale`.
- Vectors:
  - a context change named directly
  - a forged review refused
  - a mutation between capture and decision giving `stale`
  - a repeated invalid stage never deciding
