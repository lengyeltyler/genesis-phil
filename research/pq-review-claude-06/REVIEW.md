# Claude review 06 — PQ-18 disconnected assembler and retained attempts (F1/F2)

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-11 UTC.
Scope: review only. Nothing in `research/pq-18/` was modified, and the original results and manifests were preserved. No execution was connected, no keys were used, no source-wallet locks were cleared, and nothing was broadcast.
**Not a production certification. F1 and F2 remain connection blockers.**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (38 entries: all pq-18 `.cjs`, `.md` and `results/*.json`).
- **[RAN]**: executed by Claude in a disposable copy.
- **[CODEX]**: reported by Codex and not reproduced.
- **[UNTESTED]**: tested by nobody.

## 0. Integrity

- [RAN] `results/assembler-review.sha256` has 29/29 entries matching, and `results/source-sha256.json` has 21/21.
- [RAN] Comparing against my review-05 manifest, exactly these 10 files changed: PLAN-STORE.md, README.md, REORG-DESIGN.md, coordinator-evidence.cjs, fixtures.cjs, plan-crash-tests.cjs, plan-crash-worker.cjs, plan-lock-recovery.cjs, plan-store.cjs and plan-tests.cjs. The other 12 are unchanged. This agrees with `assembler-review05-delta.json`.
- [RAN] All 30 entries in `work/pq17-mac-validation/reviewed-source-sha256.json` (PQ-16/PQ-17) still match.
- [RAN] The original `results/*-tests.json` remain darwin/Codex records. My runs wrote only into the disposable copy, which has been deleted.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5, tar copy with pq-01/pq-07 node_modules symlinked read-only)

| Suite | Codex (macOS) | Claude (Linux) | What it exercises |
|---|---|---|---|
| assembler-tests | 24 | **24 pass** | Actual scanner, collector, decision and store; synthetic MPT provider; no ready plan possible |
| assembler-flow-tests | 14 | **14 pass** | Private stand-in load with fabricated `clear_local`; real decision and plan store |
| evidence-tests | 33 | **33 pass** | Offline scanner |
| tests (observation/model) | 60 | **60 pass** | Collector and model |
| plan-tests | 47 | **47 pass** | v2 store, history, quotas, staged recovery |
| plan-crash-tests | 27 | **27 pass** | Real child exits and one SIGKILL; no power loss |

All 205 recorded checks reproduce on a second OS. Not covered: physical power loss, real reboot, a live provider, a pending pool, or a positive ready flow on real evidence [UNTESTED].

## 2. Verified code facts by focus area

### 2.1 Scope mixing: selected operation, journal, slots, session/configuration, checkpoints
- [CODE] `plan-assembler.open` checks its options against an exact key set and captures `binding`/`signerPasswords` with `structuredClone`. It refuses a store whose `sourceSessionId` differs from the binding. Public methods accept only `operationId` (plus `replacePlanId` for prepare, and `planId`/`confirmation` for consume). [RAN] Covered by "public prepare rejects asserted action/context/evidenceFingerprint/pendingRelay/collect" and "changing caller binding after open cannot alter captured scope".
- [CODE] Epoch and nonce come from the authenticated, sealed operation record (`coordinator-evidence.cjs` L27–31). The selected journal must belong to the same operation ID and match `relevant` (L48). Signing slots are decoded from the journal's signed calldata (L49). Configuration is computed from the binding (L53). Selection scope (`operationId`) is part of the snapshot fingerprint (L66).
- [CODE] Signer checkpoints passed to `collect` come from the first scan. The second scan must have an identical fingerprint, which covers the signers, so both scans see the same checkpoints. `decide` receives `after`. No caller-supplied field reaches `collect` or `decide`.
- **Assessment:** no unintended mixing found within one assembler instance and one source root.

### 2.2 Bracketed scans
- [CODE] Each scan holds the source `recovery.guard` and `service.lock`, re-hashes every file it read, and re-inventories. Each signer query re-hashes its state/witness before releasing its locks. `derive` compares the fingerprints of the two scans and `canonical(selected)`.
- [RAN] "signer change during collection" and "journal change during collection" refuse the result.
- **Limits** (documented by Codex and confirmed here):
  - An A→B→A change between scans is not detected.
  - Nothing is held after the second scan, so the source service can start and act between `after` and the store write.
  - Rollback of the whole directory is undetectable.
  - Journal fields (`state`, `observed`, `receipt`) are structurally validated, not authenticated (see R6-4).

### 2.3 Consumption repeats acquisition and compares action and context
- [CODE] `consume` calls `derive` (two scans plus a collection) before any identity check, refuses if the decision is not ready, and then requires:
  - `issued.get(operationId) === planId`, i.e. the plan came from this instance
  - `record.plan.action === derived action`
  - the stored context deep-equals the derived context
- [CODE] The store then separately requires the same service instance, one-use consumption (in-memory `used` set plus persisted status), `CONSUME-NO-EXECUTION <id>`, an unexpired plan, and freshness.
- [RAN] Flow tests confirm 2 scans and 1 collection per consume. They also show refusal on changed fingerprint, signer revision, journal, original tx, head, checkpoint, changed action with identical context, a newly blocked decision, expiry, a previous instance, and a plan created directly in the generic store.
- [CODE] With the real collector, `pendingRelay` is always `'unknown'`. `decision.cjs` L39/L41 then make `review_exact_retry` and `review_revocation` unreachable. **The real assembler therefore cannot create or consume any plan today** ([RAN] "unknown pending state creates no plan or index entry").

### 2.4 History retention (F2)
- [CODE] v2 record: `attempts[]` holds `{plan, attempt}` with the full plan body and context, and each entry is validated, including its digest.
  - `prepare` copies `old.attempts`.
  - `consume` appends exactly one entry, which must equal `{plan, attempt}` as `attempts.at(-1)`.
  - A `ready` plan may not already appear in history. Duplicates are refused.
- [CODE] Quotas:
  - At 16 attempts, prepare is refused before any stage is written.
  - Prepare reserves bytes for its own future attempt plus 256 B of slack, under the 60 KiB record limit. The transaction stage (≤64 KiB) therefore always fits a maximal record.
  - Nothing is ever evicted.
- [RAN] Six staged-boundary recovery cases (prepare/consume × afterStage/afterRecord/afterIndex) and six real child-exit cases retain earlier history. Quota refusal leaves bytes unchanged. Reopening retains everything.
- [CODE] Not retained: superseded unconsumed plans (documented).

### 2.5 Isolation of stand-ins
- [CODE] `assembler-flow-tests.cjs` compiles a *private* `Module` instance of `plan-assembler.cjs` with a substituted `require` for the scanner and collector. The cached module is untouched.
- [CODE] `plan-assembler.cjs` exports only `open`. The returned API is frozen and has no injection parameter.
- [RAN] Only the two test files import `plan-assembler.cjs`. ASSEMBLER-RESULTS.md, PLAN-ASSEMBLER-DESIGN.md and the test header all state that the flow suite uses fabricated `clear_local` and makes no real readiness claim. **The documentation does not overstate coverage.**

### 2.6 Disconnection
- [CODE] New imports:
  - assembler: coordinator-evidence, observe, decision, plan-store, proofs
  - fixtures: evidence-files, signer-codec, pq-16 storage, evidence-encoding, fixtures
- [CODE] None of these sign, send, mine, unlock or mutate source data. The only writes are to the plan store and lock files.
- [CODE] Every result is `executable:false`. The only consume outcome is `consumed_without_execution`.

### 2.7 Conservative handling
- [CODE] v1 stores are refused by both `plan-store.open` and `plan-lock-recovery.rootOf` ([RAN]: v1 is refused without byte changes).
- [CODE] Unknown pending state blocks.
- [CODE] `observed:true` with `receipt:null` is refused as `previous_inclusion_unavailable` ([RAN]).
- [CODE] Signing pairs that involve slot 1 are refused ([RAN] for pairs 0/1 and 1/2).
- [CODE] Any thrown error becomes `assembly_refused`.

## 3. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R6-1 | **Medium — connection blocker** | plan-store `initialize`/`open`; plan-assembler | **One-use consumption is per plan store, not per source session.** `initialize` accepts any new directory for the same `sourceSessionId`, so several stores, each with its own assembler, can each issue and consume a plan for the same operation. Nothing on the source side records which store is authoritative. Harmless while disconnected. Once connected, it would multiply attempts. | Bind exactly one plan store to the source session under the source `recovery.guard`. For example, write a source-side marker `plan-store.json` containing the `storeId`, created exclusively and checked by every scan and by `assembler.open`. Alternatively, put the plan store inside the source root and require the source service lock for its lifetime. |
| R6-2 | **Medium — gap (not safety)** | coordinator-evidence L52–54 vs pq-11/pq-17 `journal.cjs` L36/L39 | The current source journal writer sets `state='reorged'` and **`receipt=null`** on reorg while keeping `observed=true`. Every real reorged operation is therefore refused as `previous_inclusion_unavailable`. The assembler cannot yet assess the main scenario PQ-18 exists for. REORG-DESIGN L17/L33 describe this as a source-journal change still to make. | Before relying on the assembler for reorgs, a disconnected, versioned journal format must preserve the last verified inclusion. Until then, the assembler's refusal is correct. State explicitly in the docs that real reorged journals always block today. |
| R6-3 | Low — defence in depth | plan-store `commit`/`checkStage` | The guarantee that history is never dropped is enforced only by the code that builds the next record. Neither `commit`, `checkStage`/`recover` nor reading verifies that `next.attempts` extends the previous record's `attempts`. A stage produced by a future writer bug would pass validation and roll forward with history lost. Malicious local replacement is out of scope, but a bug would be caught cheaply. | In `commit`, assert that `old.attempts` is a deep-equal prefix of `next.attempts`, and that the length grows by at most 1 (consume) or 0 (prepare). In `checkStage`, when the on-disk record still equals `previousHash`, read it and assert the same. Optionally carry an `attemptsDigest` chain in the index. |
| R6-4 | Low | coordinator-evidence selected path; journal-check | Journal `state`/`observed`/`receipt` are unauthenticated and their consistency is not cross-checked. A `confirmed_local`/`confirmed_failed_local`/`reverted_local`/`reorged` journal with `observed:false, receipt:null` gives `previousInclusion=null` and is treated as never included. `receipt` is also not tied to `j.hash`. This is masked today, because unknown pending state blocks everything and the chain lookup by hash still runs. | Set `missingPreviousInclusion` (refuse) for any post-observation state without a receipt. Require `observed` whenever `receipt` is present. Add a test for the state-based case; the current test covers only `observed:true`. |
| R6-5 | Info | plan-assembler context | The context includes `head`, so a plan can be consumed only while the head is unchanged (one block on a live chain, inside a 120 s TTL). This is conservative and correct for now; a future policy will be needed. | Later: define which fields may change between prepare and consume (head advance with identical derived decision and checkpoints) and test it. |
| R6-6 | Info | plan-assembler `serial` | Every exception becomes `assembly_refused`. Quota exhaustion, a pending staged transaction and a lock conflict look the same, so the operator cannot tell that reviewed recovery is needed. | Map known store errors to distinct non-sensitive reasons such as `plan_store_recovery_required` and `attempt_capacity`. |
| R6-7 | Info | plan-store quotas | 16 attempts per operation, never evicted, means a permanently blocked operation once exhausted (documented). | Acceptable. Document the operator path, i.e. a new operation. |

The earlier findings F3, F4 and F5 are unchanged and still open [CODE]: no abandon path for torn stages, the head-behind label, and revocation self-cancellation (coordinator-evidence L41 still sets `cancellation` for the selected revoke itself).

## 4. Status of F1 and F2
- **F2:** addressed within disconnected persistence. The complete original plan and context of every consumed attempt survive replacement, quota refusal, staged recovery and real process exit [RAN]. It remains a connection blocker because no broadcast evidence exists, R6-3 is open, power loss and reboot are untested, and whole-directory rollback is out of scope.
- **F1:** the derivation and re-derivation boundary is real and tested at module level [CODE/RAN]. The generic store remains an assertion store. It remains a connection blocker for these reasons:
  - one-use is per store (R6-1)
  - the cooperative snapshot has no lease
  - provider canonicality is trusted
  - inner SLH-DSA signatures are not verified
  - exclusive signer custody is assumed
  - no pending-pool observer exists
  - account-wide dependency policy is open
  - F02-06 is open

## 5. Remaining limitations
[UNTESTED]: power loss, reboot, live provider, pending pool, positive ready flow on real evidence, slot-pair evidence beyond refusing slot 1 (F6), A→B→A, and multi-store use.

## 6. Smallest next disconnected step
Make **exactly one plan store authoritative per source session** (R6-1):
- An exclusive source-side marker, created under the source `recovery.guard` and holding the `storeId`.
- Verified by `inspectEvidence` (as part of the fingerprint) and by `assembler.open`.
- Tests showing that a second store for the same session is refused, and that a marker change between scans refuses.

Bundle the R6-3 prefix assertions with it, since they touch the same commit path. R6-2 (a journal format that preserves inclusions) is the next step after that.
