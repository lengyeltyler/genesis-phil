# Claude review 17 — interrupted installation diagnostics (`assessInstall`)

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-12 UTC.
- **Remote HEAD** (`research/pq18-recovery-progress`): `cdd5c35fbf0f6802cdb8b60fe11d27a086d9bebf`, parent `324d76368e40b294af8a59a58c2f17e64d9417b9`. Reviewed from a fresh disposable clone.
- **Local HEAD** of the stale Mac checkout reachable here: `68533dbf2efd3bf673f5295b2baa211dcf9a4a18`. It is untouched, except that this new review directory sits untracked beside reviews 14–16.
- **Test copy:** a disposable Linux copy whose 131 `.cjs` files hash identically to `cdd5c35` (aggregate `34972a47…ee0d`).
Scope: review only. No live credentials, wallet access, migration, signing service, broadcasting, disk installation or export writer.
**Not a production certification. Adoption, execution and physical gates remain open.**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (99 entries from `cdd5c35`; file sha256 `b9bc8a1e…234f`).
- **[RAN]**: executed by Claude.
- **[CODEX]**: reported by Codex and not reproduced.

## 0. Integrity and delta
- [RAN] From `pq-18`: `results/current-revision-review.sha256` 76/76 match. From `research`: `results/source-sha256.json` 41/41 match. The 30 PQ-16/PQ-17 pinned modules: 30/30 match.
- [RAN] Against `../pq-review-claude-16/pq18-reviewed.sha256` (from `324d763`), 9 entries changed: ../ROADMAP-STATUS.md, CLAUDE-NEXT-REVIEW.md, JOURNAL-V3-PROPOSAL.md, README.md, journal-v3-stage.cjs, journal-v3-stage-tests.cjs, and results current-revision-review/journal-v3-stage-tests/source-sha256. New: REVIEW16-RESPONSE.md. **The envelope and codec modules are unchanged.**
- [RAN] My five review-16 files in the commit are byte-identical to my originals.
- [CODE] **No runtime import:** only `journal-v3-codec`, `journal-v3-stage` and their tests import the v3 modules. The store, scanner, classifier, registration and export code don't.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5, process identity checks working)

| Suite | Recorded | Claude rerun | Class |
|---|---|---|---|
| journal-v3-stage-tests | 35 (Codex Mac) | **35 pass** | In-memory stage and assessment; actual collector over synthetic provider |
| journal-v3-codec-tests | 36 (Mac) | **36 pass** | Codec |
| exact-bytes-tests | 26 (Mac) | **26 pass** | Pure helper |
| tests (observation/model) | 66 (Mac) | **66 pass** | Actual collector/model |
| snapshot-classifier, evidence, store-identity | 26/33/13 (prior) | **26/33/13 pass** | Actual scanner |
| sealed-crash-tests | 4 (prior) | **4 pass** | Real child exits |
| assembler-tests | 32 (prior) | **32 pass** | Actual acquisition; pending unknown, so no ready plan |
| sealed-journal-tests | 36 (prior) | **36 pass** | Actual collector/scanner/assembler |
| assembler-flow-tests | 14 (prior) | **14 pass** | **Fabricated ready flow: private stand-ins with a clear pool, not real acquisition** |
| inclusion, authority, plan, plan-crash | 32/13/54/27 (prior) | **32/13/54/27 pass** | As before |

**Actual reruns: all 447 checks across 15 suites pass on `cdd5c35`.** Codex's 163 fresh Mac checks and 284 prior results are shown separately above.

## 2. Verified facts (`journal-v3-stage.cjs`, 49 lines)
- [CODE] `assessInstall(input, current, context)`:
  1. Takes a private copy of `current` if it is a Buffer in (0, 512 KiB]; otherwise treats it as `null`.
  2. Calls `verifiedPair(input, context)` **without** a required parent. That unseals the stage, strictly decodes both images into private copies and runs `checkTransition`, which authenticates both records.
  3. **Any** exception gives `invalid_stage`.
  4. Then, in order: exact `equals(before)` gives `roll_forward_eligible`, exact `equals(after)` gives `already_installed_clear_stage`, and anything else gives `foreign_preserve`.
  The labels are mutually exclusive, because a valid pair can never have identical before and after.
- [CODE] `decode` still passes `copy(current)` as the required parent, so ordinary decode remains **parent-only**.
- [CODE] The exports are frozen `{build, decode, assessInstall}`. The function returns a plain string. There is no file, delete, replay or install capability.

### Independent probe ([RAN], `claude17-probe.cjs`, with a valid r1→r2 stage and a genuine r3)

| Current | Label |
|---|---|
| exact parent r1 | `roll_forward_eligible` |
| installed child r2 | `already_installed_clear_stage` |
| later genuine r3 | `foreign_preserve` (a separate r2→r3 stage assesses r3 as installed) |
| same-revision re-seal of r2 | `foreign_preserve` |
| leading-space r1, trailing-newline r2 | `foreign_preserve` |
| garbage, null, undefined, string, oversize | `foreign_preserve` |
| `Uint8Array` holding r1's exact bytes | `foreign_preserve` (not a Buffer; conservative, R17-2) |

- **Validation precedence:** each of the following gives `invalid_stage` against **every** current (r1, r2, r3 and null):
  - a damaged tag, a wrong password, another store's context
  - authenticated reversed, skipped, same-image, reseal-child and whitespace-padded-before stages
  - a record passed as a stage, and a null stage
- **Inputs and outputs:** the stage and current buffers are byte-identical after the call, and the result is `typeof 'string'`.
- **Decode:** `decode` accepts parent r1 and refuses r2 and r3 with "stage parent mismatch".
- **KDF count:** 3 for every valid assessment (parent, child, foreign or missing current), 1 for a damaged tag, 3 for an authenticated skipped transition, 0 for malformed framing. This confirms there is no decryption of `current`.

## 3. Would a fourth authentication of `current` add information?
[RAN] Yes, diagnostically, but it should not change the labels. Classifying the foreign current against the validated child gives:
- later genuine r3: `export_pending` (descends from the child)
- same-revision fork: `snapshot_diverged`
- whitespace variant: `snapshot_diverged`
- garbage: `foreign_or_invalid`

So a fourth authentication would split `foreign_preserve` into "installed, then advanced", "diverged" and "unreadable". Only an **adjacent** descendant can be *proved*, by `checkTransition(after, current)`. Longer gaps are endpoint-consistent only (R15-2). The cost is +1 scrypt if it reuses the already authenticated child, or +2 through the current `classify`. The safe action is the same in every case (preserve), so this belongs in a sub-diagnostic, not a new authority (R17-1).

## 4. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R17-1 | Low — input to the next design | `assessInstall` | `foreign_preserve` lumps together a genuinely superseded stage (installed, then advanced), a fork, a byte variant and an unreadable or missing current. A future clean-up decision will need to tell "superseded" apart without weakening "preserve". | Keep the four labels unchanged. Optionally return an informational `currentRelation` (`adjacent_descendant_of_after` only when `checkTransition(after, current)` passes, `endpoint_consistent_descendant`, `diverged`, `unauthenticated`). Grant it no authority, and test each case. |
| R17-2 | Info | `assessInstall` input contract | A non-Buffer current (a `Uint8Array` or string with identical bytes) is treated as missing, giving `foreign_preserve`. That is conservative and correct for an fs-sourced Buffer, but undocumented. | Document "current must be a Node Buffer, or absent". |
| R17-3 | Info | `invalid_stage` | It deliberately does not separate a wrong password or context from damage (documented). A future operator view may want a context check that is separate from stage integrity. | Leave as is, and address it in recovery tooling design. |
| R17-4 | Info | momentary observation | The stage and current are separate snapshots, so the label is only valid at that instant (documented). | Any future action must re-observe under locks (existing design requirement). |

No correctness or safety bug was found. R16-1 is resolved as specified, R16-2 is confirmed (3 KDFs), R16-3 is documented, and R16-4 is unchanged.

Still open: runtime v2 shared AAD, KDF cost (R8-4/R16-2), temporary-file handling, stale-review protection, interrupted recovery, source-version gates and single recovery dispatch, quotas, the 2 MiB export limit, whole-store rollback, malicious password holders, provider and pending evidence, inner signatures, execution lease, custody and physical durability, F02-06.

## 5. Smallest next disconnected step
**A pure temporary-image consistency model (no filesystem).** Extend the diagnostic to the triple (stage, current, temp), mirroring the v2 commit order (stage → temp → rename → clear). Temp may be absent, equal to `after`, torn, or other bytes.
- Valid combinations:
  - (current = before, temp absent or = after) gives roll-forward eligible.
  - (current = after, temp absent) gives clear-stage eligible.
  - (current = after, temp = after) is also legitimate. v2-style recovery rewrites the temp file even after the rename, so an interruption there leaves both equal to `after`. It must not be treated as a contradiction.
- Inconsistent: a torn temp, or temp bytes that are neither absent nor `after`, in any state. Preserve them.
- Fold in the R17-1 `currentRelation` sub-diagnostic. Strings only, no authority, vectors for every cell.
