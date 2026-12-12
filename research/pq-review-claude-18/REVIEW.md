# Claude review 18 — temporary record consistency (`assessWithTemp`, `relationToChild`)

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-12 UTC.
- **Remote HEAD** (`research/pq18-recovery-progress`): `37a22a8937819be2eb44b3898954538f1661d7b9`, parent `cdd5c35fbf0f6802cdb8b60fe11d27a086d9bebf`. Reviewed from a fresh disposable clone.
- **Local HEAD** of the stale Mac checkout reachable here: `68533dbf2efd3bf673f5295b2baa211dcf9a4a18`. It is untouched, except that this new review directory sits untracked beside reviews 14–17.
- **Test copy:** a disposable Linux copy whose 131 `.cjs` files hash identically to `37a22a8` (aggregate `b40327db…f241`).
Scope: review only. Original results, reviews and probes preserved. No wallet, credentials, migration, signing service, broadcast, disk installation or export writer.
**Not a production certification. Adoption, execution and physical gates remain open.**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (100 entries from `37a22a8`; file sha256 `fb76aaec…fdc4`).
- **[RAN]**: executed by Claude.
- **[CODEX]**: reported by Codex and not reproduced.

## 0. Integrity and delta
- [RAN] From `pq-18`: `results/current-revision-review.sha256` 77/77 match. From `research`: `results/source-sha256.json` 41/41 match. The 30 PQ-16/PQ-17 pins: 30/30 match.
- [RAN] Against `../pq-review-claude-17/pq18-reviewed.sha256` (from `cdd5c35`), 10 entries changed: ../ROADMAP-STATUS.md, CLAUDE-NEXT-REVIEW.md, JOURNAL-V3-PROPOSAL.md, README.md, journal-v3-codec.cjs, journal-v3-stage.cjs, journal-v3-stage-tests.cjs, and results current-revision-review/journal-v3-stage-tests/source-sha256. New: REVIEW17-RESPONSE.md.
- [RAN] My five review-17 files in the commit are byte-identical to my originals, including the corrected REVIEW.md.
- [CODE] **No runtime import:** only the v3 codec and stage modules and their tests import v3 code.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5, process identity inspection working)

| Suite | Recorded | Claude rerun | Class |
|---|---|---|---|
| journal-v3-stage-tests | 58 (Codex Mac) | **58 pass** | In-memory stage, assessment and temp matrix; actual collector over synthetic provider |
| journal-v3-codec-tests | 36 (Mac) | **36 pass** | Codec |
| exact-bytes-tests | 26 (Mac) | **26 pass** | Pure helper |
| tests (observation/model) | 66 (Mac) | **66 pass** | Actual collector/model |
| snapshot-classifier, evidence, store-identity | 26/33/13 (prior) | **pass** | Actual scanner |
| sealed-crash-tests | 4 (prior) | **4 pass** | Real child exits |
| assembler-tests | 32 (prior) | **32 pass** | Actual acquisition; pending unknown, so no ready plan |
| sealed-journal-tests | 36 (prior) | **36 pass** | Actual collector/scanner/assembler |
| assembler-flow-tests | 14 (prior) | **14 pass** | **Synthetic ready flow: private stand-ins with a fabricated clear pool, not actual acquisition** |
| inclusion, authority, plan, plan-crash | 32/13/54/27 (prior) | **pass** | As before |

**Actual reruns: all 470 checks across 15 suites pass on `37a22a8`.** Codex's 186 fresh Mac checks and 284 prior results are shown separately above.

## 2. v2 two-child interruption (inspection of `sealed-journal-store.cjs`, unchanged)
[CODE] The ordering confirms the case is legitimate:
- `finish` writes `record.json.staging` from `after` **only if it is missing**, then renames it over `record.json`, then unlinks the stage.
- `stage()` accepts current ∈ {before, after} and requires any temp to equal `after`.
- `recover` calls `finish` again.

So an interruption after the rename, followed by a recovery interrupted after it recreated the temp, leaves current = after **and** temp = after. Reporting `already_installed_clear_stage` with `tempRelation:'after'` is correct, and as documented it grants no authority to clear either file.

## 3. Verified facts
- [CODE] `assessWithTemp(stage, current, temp, ctx)`:
  - It takes private copies of both observations (Buffer, 1..512 KiB only).
  - It verifies the complete pair first. On any failure it returns frozen `{label:'invalid_stage', currentRelation:'unchecked', tempRelation:'unchecked'}`.
  - `tempRelation` is `absent` **only** for `temp === null`, `after` for exact byte equality with the child, and otherwise `inconsistent`.
  - The label is `foreign_preserve` whenever temp is inconsistent; otherwise it is the same `currentMatch` used by `assessInstall`.
  - `currentRelation` is computed **after** the label and never feeds back into it.
- [CODE] `relationToChild` re-reads child and current (any failure gives `unauthenticated`).
  - At gap 1 it calls `verifyAdjacent`, the same function `checkTransition` uses: full original-transaction check, consecutive revision, ancestry and retained inclusion, and reseal refusal.
  - Gaps above 1 or below −1 are checked by endpoint ancestry only.
  - At gap −1 it calls `verifyAdjacent(current, child)`.
  - Any exception inside gives `diverged`. **A failed adjacent proof never falls back to endpoint consistency.**
- [CODE] `assessInstall` is unchanged in behaviour (four string labels, no temp inspection). `decode` is unchanged (parent-only).

### Independent probe ([RAN], `claude18-probe.cjs`, genuine chain r1→r4, stage r1→r2)
**Full matrix:** 7 currents × 8 temps = 56 cells. The currents were parent, child, later r3, missing (`null`), `undefined`, a `Uint8Array` of the parent, and a whitespace-prefixed parent. The temps were absent, exact child, torn child, parent bytes, `undefined`, empty Buffer, a `Uint8Array` of the child, and a newline-suffixed child.
- Every cell matches the documented table. Parent with temp absent or child gives roll-forward eligible. Child with temp absent or child gives already installed. Every other cell gives `foreign_preserve`.
- A torn, other, `undefined`, empty, `Uint8Array` or byte-variant temp **always** preserves, even with an exact parent or child current.
- `null` current is `missing`. `undefined` and `Uint8Array` currents are `unreadable`.
- All results are frozen, with exactly 3 string fields.
- **In every cell, the label equals `assessInstall`'s label unless the temp is inconsistent**, which confirms `currentRelation` never changes the decision.

**Invalid-stage precedence:** a damaged tag, an authenticated skipped stage, a null stage and another store's context, combined with every current {r1, r2, null} and temp {null, r2}, produce only `invalid_stage | unchecked | unchecked`.

**Relations:**

| Current | `currentRelation` | Label |
|---|---|---|
| genuine r3 | `adjacent_descendant_of_after` | `foreign_preserve` |
| genuine r4 | `endpoint_consistent_descendant` | `foreign_preserve` |
| authenticated rev-3 reseal-only (r2's journal) | **`diverged`** (adjacent proof failed, no fallback) | `foreign_preserve` |
| rev-4 with a fabricated rev-3 digest but r2's digest intact | `endpoint_consistent_descendant` (longer gaps are endpoint-only) | `foreign_preserve` |
| r1 against an r3→r4 stage | `endpoint_consistent_older` | `foreign_preserve` |
| whitespace parent (gap −1, different bytes) | `diverged` | `foreign_preserve` |
| garbage | `unauthenticated` | `foreign_preserve` |
| **r3 content re-sealed under the password (different bytes)** | `adjacent_descendant_of_after` | `foreign_preserve` |

The last row is R18-1.

**Other checks:**
- **Inputs:** the stage, current and temp buffers are byte-identical after the call.
- **Decode** accepts the parent and refuses the child. `assessInstall` returns strings: roll-forward, installed, preserve, preserve.
- **KDF counts:**

  | Path | scrypt runs |
  |---|---|
  | Parent or child match (with or without temp) | 3 |
  | Missing current | 3 |
  | Authenticated later current | **5** |
  | Garbage current | 4 |
  | Damaged stage | 1 |
  | `assessInstall` on a later current | 3 |

## 4. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R18-1 | Low — input to stale-review design | `relationToChild` | `adjacent_descendant_of_after` proves **structure**, not **uniqueness**. Any distinct, validly sealed next revision of the child qualifies, including a password-holder re-seal of the same content with different bytes (probe). Two different "adjacent descendants" can coexist. A relation label therefore must not identify evidence. | Stale-review detection (next step) should bind the exact SHA-256 digests of stage, current, temp and child, and compare digests, never relation labels. Note in the proposal that relations are not identity. |
| R18-2 | Info — cost | `relationToChild` | It re-authenticates the child that `verifiedPair` has already authenticated. An unmatched authenticated current costs 5 KDFs, where 4 would do. | Pass the already validated child image into the relation helper. Fold this into the R8-4/R16-2 KDF decision. |
| R18-3 | Info | `tempRelation` | An empty Buffer, `undefined` or a typed array temp is `inconsistent`, which is correct and conservative. The caller contract (only `null` means confirmed absence) depends on future fs code mapping ENOENT to `null` and **every other** error to a non-null value. | When filesystem integration comes, test that EACCES, EISDIR and similar never map to `null`. |
| R18-4 | Info | relations | `adjacent_parent_of_after` and gap-0 `after` are unreachable from `assessWithTemp`, because exact matches are handled first. They are reachable only by calling `relationToChild` directly. | None needed. Optionally document it. |

No correctness or safety bug was found. R17-1 is resolved as a non-authoritative diagnostic, R17-2 is documented and tested, and R17-3/R17-4 are unchanged and documented.

Still open: stale-review protection, interrupted recovery, the v2 runtime shared AAD, KDF cost, source-version refusal and single recovery dispatch, quotas, the 2 MiB export limit, rollback, malicious password holders, provider and pending evidence, inner signatures, execution lease, custody, reboot and power loss, F02-06.

## 5. Smallest next disconnected step
**Pure stale-review detection over exact in-memory evidence.**
- `review = snapshotEvidence(stage, current, temp, ctx)` returns frozen `{label, currentRelation, tempRelation, digests:{stage, current|null, temp|null, before, after}}`, computing SHA-256 over the exact bytes.
- `recheck(review, stage, current, temp, ctx)` returns `unchanged` only if every digest, including explicit-null absences, is identical and the label is reproduced. Otherwise it returns `stale` with the changed fields named.
- Vectors:
  - one-byte changes in each input
  - null ↔ empty-buffer temp
  - a re-sealed child with the same content (different digest, R18-1)
  - swapping a valid temp for a torn one between review and recheck
No filesystem, no authority, strings and digests only.
