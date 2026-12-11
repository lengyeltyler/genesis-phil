# Claude review 07 — PQ-18 source authority (R6-1), transition validation (R6-3), inclusion journal (R6-2/R6-4)

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-11 UTC.
Scope: review only. Nothing in `research/pq-18/` was modified, and the original results and manifests were preserved. No real wallet was registered or migrated, no real locks were cleared, no secrets were read, and nothing was signed or broadcast.
**Not a production certification. F1, F2 and F02-06 are not closed.**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (52 entries: all pq-18 `.cjs`, `.md`, `results/*.json` and `results/*.sha256`).
- **[RAN]**: executed by Claude in a disposable copy.
- **[CODEX]**: reported by Codex and not reproduced.
- **[UNTESTED]**: tested by nobody.

## 0. Integrity
- [RAN] `results/inclusion-review.sha256`: 37/37 match. `results/source-sha256.json`: 25/25 match. The 30 pinned PQ-16/PQ-17 files: 30/30 match.
- [RAN] Against my review-06 manifest, 14 entries changed: PLAN-ASSEMBLER-DESIGN.md, PLAN-STORE.md, README.md, assembler-flow-tests.cjs, assembler-tests.cjs, coordinator-evidence.cjs, journal-check.cjs, observe.cjs, plan-assembler.cjs, plan-store.cjs, plan-tests.cjs, and results assembler-tests/plan-tests/source-sha256.
  - New files: INCLUSION-JOURNAL.md, INCLUSION-RESULTS.md, PLAN-AUTHORITY.md, REVIEW06-RESPONSE.md, authority-tests.cjs, inclusion-journal.cjs, inclusion-tests.cjs, plan-authority.cjs, plus new results files.
  - `decision.cjs` is unchanged.
- [RAN] The original `results/*-tests.json` all remain darwin records. My runs wrote only to the disposable copy, which has been deleted.
- Process note:
  - Codex's `authority-tests.json` (13:17Z), `plan-tests.json` and `plan-crash-tests.json` (13:18Z) predate the 13:44Z changes to `coordinator-evidence.cjs`, `observe.cjs` and `journal-check.cjs`. Codex states this openly.
  - My rerun covers the current code for all eight suites.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5)

| Suite | Codex (macOS) | Claude (Linux) | Class |
|---|---|---|---|
| inclusion-tests | 31 | **31 pass** | Pure transitions, plus one serialized fixture read by the actual scanner/assembler |
| tests (observation/model) | 60 | **60 pass** | Actual collector/model, synthetic MPT provider |
| evidence-tests | 33 | **33 pass** | Actual offline scanner, disposable fixtures |
| assembler-tests | 29 | **29 pass** | Actual acquisition; no ready plan possible |
| assembler-flow-tests | 14 | **14 pass** | **Private stand-ins**, fabricated `clear_local` |
| authority-tests | 13 | **13 pass** | Disposable source registration |
| plan-tests | 54 | **54 pass** | Plan-store persistence and staged recovery (simulated interruption) |
| plan-crash-tests | 27 | **27 pass** | Real child exits and one SIGKILL; no registration interruption |

**All 261 checks reproduce on current code.** Never tested by anyone: power loss, reboot, interrupted registration, a durable new-format journal writer, a live provider, pending-pool observation, and a positive ready flow on real evidence.

## 2. Verified code facts

### 2.1 Authority enforcement (R6-1)
- [CODE] `plan-authority.register` performs these steps:
  - opens the plan store (taking its lease)
  - checks that the store's `sourceSessionId` equals the binding's
  - takes the source `recovery.guard` and `service.lock` (purpose `pq18-plan-registration`)
  - checks that the source `metadata.json` deep-equals the binding
  - creates `pq18-plan-authority.json` exclusively (`wx`, 0600, fsync of file and directory)
  The marker binds the schema, source session, resolved source path, resolved store path and store ID. Source and store must be distinct, non-nested, private and symlink-free.
- [CODE] The assembler enforces the marker at four points:
  - at `open`, via `Authority.check` under source locks
  - before scan 1
  - inside both scans: `coordinator-evidence` L23 reads the marker under source locks, validates it, and fingerprints its exact bytes, which are re-hashed at the end of the scan
  - after scan 2
  Expected `{storeDirectory, storeId}` come from the assembler's held store handle, never from the caller.
- [RAN] Refused cases: second store, copied store or source path, held guard/service/lease, torn marker, symlinked marker, byte change between scans, identity change during collection, and marker removed after open.
- [CODE] The scope is one cooperative source root, as documented. PQ-16/PQ-17 source writers ignore the marker. [CODE: neither inventories the source root; grep finds `readdirSync` only on journal dirs.] The marker is therefore invisible to legacy wallets: harmless to them, but also not a lease.

### 2.2 History checks after partial commit (R6-3)
- [CODE] A shared `transition(old, next)` runs in both `commit` and `checkStage`. It requires:
  - the same operation and `previousHash = hash(old)`
  - generation +1
  - an unchanged deep-equal history prefix
  - prepare: new plan id and equal history length
  - consume: old status ready, unchanged plan, and exactly one appended entry
- [CODE] Stage v2 embeds `previousRecord`, with `hash(previousRecord) === previousHash` bound through `oldIndexHash`. The check therefore still works after the record file has already been replaced (afterRecord/afterIndex).
- [CODE] Stage cap is 128 KiB, which is at least 2 × 60 KiB of records plus the wrapper. A v1 stage fails the exact-key check and is preserved.
- [RAN] Covered: dropped, altered and skipped-generation transitions are refused; recovery refuses dropped history at all three boundaries; the old stage format is refused without deletion.

### 2.3 Journal provenance and scope (R6-2)
- [CODE] `inclusion-journal.validate` is strict:
  - exact keys, `executable:false`, and all legacy structural checks
  - `lastInclusion.transactionHash === r.hash`
  - outcome allowed for the method (asset failure only for transfer)
  - state matches receipt and inclusion: confirmed states require `receipt === receipt(lastInclusion)`; reorged/uncertain require `receipt:null` with a retained inclusion; no inclusion implies unobserved `submitted`/`submission_unknown`
- [CODE] `advance` accepts only an observation object that the actual `collect` created in this process (`observe.cjs` WeakSet/WeakMap). Its recorded scope must deep-equal `{trusted, operation derived from the record's own signed tx, previousInclusion}`. Results:
  - inclusion replaces `lastInclusion` (same tx)
  - a missing receipt with the old block still canonical becomes `observation_uncertain`
  - a changed block becomes `reorged`, but only if head ≥ inclusion; otherwise `observation_uncertain`
  - in every case the retained inclusion is kept
- [CODE] `begin` refuses any legacy record that is not unobserved/no-receipt. Lost history is never reconstructed.
- [CODE] **Provenance stops at the process boundary.** `journal-check.validate` routes any on-disk `ObservationJournal.v1` to structural validation only, and the scanner uses its `lastInclusion` as `previousInclusion`. See R7-1.

### 2.4 State/receipt inconsistencies and conservative legacy handling (R6-4)
- [CODE] For selected legacy journals, `missingPreviousInclusion = observed || post-observation state || receipt !== null` (`coordinator-evidence` ~L56). Every legacy journal that ever observed anything, including correctly confirmed ones, is refused, and no legacy receipt is promoted.
- [CODE] For new-format journals, `(observed || post) && !lastInclusion` is refused. `validate` already makes that combination impossible.
- [RAN] All four `observed:false` post-state cases are blocked at the assembler, and legacy receipt promotion is refused.

### 2.5 Execution disconnection
- [CODE] New modules import only lock, evidence-files, plan-store, journal-check, observe, evidence-encoding and proofs. There is no sign, send, mine, unlock or file-writer API. `inclusion-journal` exports `SCHEMA, MAX_BYTES, validate, begin, advance` and never writes.
- [CODE] `decision.cjs` is unchanged. The actual collector still always returns `pendingRelay:'unknown'`, so `review_exact_retry`/`review_revocation` remain unreachable outside the private stand-in harness. Every output is `executable:false`.

## 3. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R7-1 | **Medium — adoption/connection blocker** (partly documented) | journal-check L18 → coordinator-evidence ~L54 | The collector provenance (WeakMap) protects only `advance()` in memory. The read path accepts **any** structurally consistent `ObservationJournal.v1` on disk and passes its `lastInclusion` to the collector. Because no durable writer exists, no on-disk new-format record has provable origin. A `lastInclusion` that was never observed, such as a non-canonical block hash, is labelled `orphaned_local`, and the decision then follows the orphan/retry route. This is blocked today only because pending state is unknown. | (a) The future durable writer should seal each new-format record (AEAD under the session's storage key, with AAD = sessionId, operationId, generation and previous-record hash), and the scanner should refuse unsealed new-format journals. (b) Until then, have the scanner tag new-format inclusion as `provenance:'unauthenticated_local'`, and have the assembler refuse retry/revocation-class actions derived from it. |
| R7-2 | Low (F4 now reachable) | decision.cjs (unchanged), observe L74 | New-format journals now bring a retained inclusion into the decision path. When head H is below that inclusion, the collector still labels it `orphaned_local`, and `decide` has no head-behind guard. The journal layer correctly records uncertainty, but the assembler's recommendation does not. Exact-byte retry stays idempotent, but the recommendation is wrong. | In `decide` (or the assembler before it): if `inclusion.previous` and `head.number < previous.number`, return `blocked/head_behind_previous_inclusion`. Add an assembler-level test for it. |
| R7-3 | Low | coordinator-evidence L23 | `Authority.validate(marker, {directory: root, binding, ...authority})` spreads the caller-supplied `authority` **after** `directory`/`binding`. A direct `inspectEvidence` caller passing `authority.directory` could make a copied registered source at another path validate against its original path. The assembler is not affected, since it passes only `{storeDirectory, storeId}`. | Require `authority` to have exactly the keys `storeDirectory storeId`, and put `directory: root, binding` after the spread. |
| R7-4 | Info | coordinator-evidence L23 | When a marker exists, ordinary (non-authority) scans validate it against the marker's own store path, so a moved or deleted store makes ordinary evidence unavailable for that source. This is availability only and fails closed. | Document it, or skip store-path existence for non-authority scans while still fingerprinting the marker. |
| R7-5 | Info | registration | A torn marker permanently blocks the assembler with no reviewed recovery (documented). PQ-17 owner classification looks purpose-agnostic (`lock.cjs` L136), so a stale source lock left by registration may already be recoverable by PQ-17's reviewed recovery. This is untested. | Add a crash test for registration, and a reviewed quarantine for a torn marker that requires an idle source and store. |
| R7-6 | Info | legacy selection | Every observed legacy operation is refused, including correctly confirmed ones. This is conservative and correct given unbound legacy receipts. It means that today the assembler can assess only never-observed legacy operations or new-format fixtures. | Keep this until an explicit, reviewed adoption policy exists. |

Still open and unchanged: F3, F4 (collector label; see R7-2), F5, R6-5, R6-6, R6-7, provider canonicality, inner SLH-DSA validation, exclusive signer custody, pending-pool observation, execution lease, account-wide dependency policy, power loss/reboot, and F02-06.

## 4. Scope distinctions
- **Actual acquisition vs stand-ins:** assembler-tests and inclusion read-integration use the real scanner, collector and decision. The flow suite substitutes acquisition privately (verified again: only test files import `plan-assembler.cjs`, and the export has no hook). No positive ready flow has been shown on real evidence.
- **Pure transitions vs durable persistence:** the new journal is pure in-memory transitions plus a structural read path. There is no writer, no staged commit and no interrupted-write recovery. Plan-store persistence is durable (fsync, staged recovery, real child exits) but has not been tested against power loss.
- **Cooperative root vs clone/rollback:** authority and fingerprints protect a single cooperative root against concurrent cooperating processes and path copies. They do not detect clones made before registration, whole-directory rollback, A→B→A changes, hostile same-user edits, or source activity after scan release.

## 5. Smallest next disconnected step
1. Two small patches with tests: **R7-3** (strict `authority` keys and spread order) and **R7-2** (head-behind guard in the decision path).
2. Then the **sealed, durable new-format journal store** for disposable fixtures (R7-1a):
   - AEAD-sealed records with session/operation/generation/previous-hash AAD
   - staged commit with the R6-3-style transition validator
   - a scanner that refuses unsealed or unknown-provenance new-format journals
   - crash tests at each durable boundary
   No legacy migration and no connection to live writers.
