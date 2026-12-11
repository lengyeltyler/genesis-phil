# Claude review 05 — PQ-18 disconnected implementation

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-11 UTC.
Scope: review only. Nothing in `research/pq-18/` was modified. No execution path was connected, nothing was broadcast, no user keys were used, no source wallet was migrated, no real locks were cleared, and no real secrets were accessed.
**This is not a production certification.**

Evidence classes used throughout:
- **[CODE]**: verified by reading the source at the hashes in `pq18-reviewed.sha256`.
- **[RAN]**: executed by Claude in an isolated copy, using the runners' own disposable fixtures.
- **[CODEX]**: claimed in Codex's documents or results and not reproduced by Claude.
- **[UNTESTED]**: tested by nobody.

## 0. Review window and integrity

- [RAN] All 17 entries in `pq-18/results/source-sha256.json` match the files on disk. No other `.cjs` file exists in pq-18, and nothing outside pq-18 (other than its own tests) imports pq-18 modules.
- Codex edited files during this review window:
  - `plan-store.cjs` at 03:44Z, `plan-crash-tests.cjs` at 03:45Z and `README.md` at 03:47Z on 2026-12-11. `source-sha256.json` was re-pinned at 03:47:40Z.
  - My reading of `plan-store.cjs`, `plan-lock-recovery.cjs` and `coordinator-evidence.cjs`, and all of my test runs, came after that point.
  - `observe.cjs`, `decision.cjs` and `signer-intent.cjs` have been unchanged since 2026-12-10.
  - `pq18-reviewed.sha256` records exactly what I reviewed. If anything changes afterwards, these findings must be re-checked against it.
- [RAN] Original `pq-18/results/*.json` were not written by me: they remain darwin/v22.14.0 records. My runs wrote only into the isolated copy.

## 1. Reproduction

[RAN] I ran the tests on Linux aarch64 with Node v22.23.5, from a tar copy of `research/` that had the pq-01/pq-07 node_modules symlinked read-only:

| Runner | Codex (darwin, v22.14.0) | Claude (linux, v22.23.5) |
|---|---|---|
| tests.cjs (observation/model) | 60 | **60 pass** |
| evidence-tests.cjs | 33 | **33 pass** |
| plan-tests.cjs | 38 | **38 pass** |
| plan-crash-tests.cjs (real child exits + one SIGKILL) | 21 | **21 pass** |

The 152 checks are therefore reproduced on a second OS. They are not reproduced with power loss, real reboot, a network filesystem, or a real provider [UNTESTED].

## 2. Verified code facts by focus area

### 2.1 Ancestry and evidence trust boundaries
- [CODE] `observe.cjs` uses only five read methods. Account/storage proofs are fetched at block number H and verified against `H.stateRoot`. Every seen header is re-read at the end, with at most 3 attempts and a 120 s freshness limit. `pendingRelay` is always `'unknown'`.
- [CODE] Ancestry is judged by the *provider's canonical hash at a checkpoint number*. There is no parentHash linkage, so the provider is trusted for canonicality. This is documented, and it is the main remaining trust boundary.
- [CODE] `coordinator-evidence.cjs` treats `password` and `binding` as caller-trusted (stated at line 2). The binding must deep-equal `metadata.json`.

### 2.2 Exact scope of coordinator completeness
[CODE] `coordinatorComplete:true` is returned only when all of the following hold:
1. `recovery.guard` and `service.lock` are held for the whole scan. No stale clearance is performed, so a cooperating service or recovery cannot run in parallel.
2. Operation files are contiguous `1..N`. N ≥ `index.count` (index lag is tolerated, and unindexed records *are* scanned). There are no staging/unknown names.
3. Every operation authenticates under the session password and binding. Its recomputed digest equals its stored digest, and its state is in the known set. No submission-class state exists without a journal.
4. Every journal pairs with an operation (`seenJournals.size === journals.length`). Each journal is validated under its own `.action-lock` and must agree on request, digest, method and hash.
5. The signer queries for slots **0 and 2** succeed. Both inventories and all read fingerprints are unchanged at the end.
6. The snapshot fingerprint binds the session, epoch, nonce, file hashes and signer results.

What it does **not** cover (some of this is documented by Codex):
- Copies or backups of the coordinator root, and rollback of the whole directory.
- The pending pool.
- Another session for the same account.
- Slot 1.

**Assessment.** Leaving slot 1 out is sound for 2-of-3: every valid signature pair includes slot 0 or slot 2 (contract `uint8[2] slots`). That only holds if the slot-0 and slot-2 stores are the *sole* signing instances of those keys and record each intent before signing. The design should state this assumption explicitly. See F6.

### 2.3 Signer-only cancellation and pruned-history refusal
- [CODE] `signer-intent.cjs` reads state/witness under PQ-17 locks, in path order, and re-hashes after the callback. It returns `retained:false` when the requested nonce is below the floor.
- [CODE] `decision.cjs` L33 returns `intent_evidence_incomplete` if any slot is unavailable or not retained. L34 sets cancellation if the coordinator has a matching revoke *or* either signer holds a revocation latch, so a revocation visible only to a signer is honoured.
- [CODE] L45 requires a transfer retry to have the retained `transferDigest` of **both** signing slots equal to the operation digest.
- [RAN] These behaviours are exercised by the 60 and 33 test suites.

### 2.4 Plan IDs, session binding and one-use consumption
- [CODE] Plan id = SHA-256 of the canonical body: random 16-byte nonce, action, full context, `serviceInstance`, created/expires (TTL ≤120 s) and `executable:false`. `validateRecord` recomputes it.
- [CODE] `consume` requires all of the following:
  - status `ready`
  - the exact plan id and the `CONSUME-NO-EXECUTION <planId>` confirmation
  - `plan.serviceInstance === service.instance`, which means a plan from a previous session is never consumable
  - the id is not in the in-memory `used` set (defeats same-session restore of the index and record)
  - the context deep-equals the stored context
  - the plan is unexpired
  - head freshness ≤120 s, plus a 30 s `validUntil` margin for retry
- [CODE] Recovery of a staged *consume* adds the id to `used`. Recovery of a staged *prepare* yields a ready plan bound to the dead instance, so it is never consumable.

### 2.5 Indexed staged-commit protocol
- [CODE] The commit point is `transaction.staging`: an exclusive create, write, fsync file and fsync directory.
- [CODE] `finish` then:
  - stages and renames the record
  - stages and renames the index
  - unlinks the stage and fsyncs the root
- [CODE] Any leftover stage blocks ordinary operations. `checkStage` accepts only these states:
  - the index is at `previousHash` or `nextHash`
  - the unrelated index content hashes to `oldIndexHash`
  - the record is at prev/next
  - the inventory is exact
  - any per-file `.staging` files match the expected bytes
- [CODE] Rolling forward requires `RECOVER-NO-EXECUTION <txHash>`. The design rolls forward only; it never rolls back.

### 2.6 Evidence preservation through interruption
- [CODE] Lock recovery hashes data and never repairs it. Quarantine:
  - moves only reviewed stale locks, with a hash check (PQ-17 `moveReviewedStale`), and moves `service.lock` last
  - writes a manifest first and `complete.json` last
  - re-checks the data fingerprint
- [RAN] Covered by the crash suite: data is byte-identical after recovery, partial quarantine resumes with a fresh review, a torn staged payload is preserved and refused, and quota refusal keeps prior evidence.

### 2.7 Guard takeover and lock classification
- [CODE] A lock counts as stale only if *recognized*: the JSON `lock` field equals the target name and the purpose is on the per-lock allowlist. PQ-17 must also classify it stale.
- [CODE] Legacy, malformed, foreign or unrecognized-purpose locks are refused and preserved.
- [CODE] Guard takeover is bound to `{storeId, dataFingerprint, lock}` and uses the PQ-17 marker chain.
- [RAN] Covered by the crash suite, including SIGKILL: a live holder is refused, and recovery succeeds after it exits.

### 2.8 Quota behaviour
[CODE] Limits:
- record 60 KiB, stage 64 KiB, index 2 MiB, ≤10,000 records
- evidence archive ≤256 files/dirs, 16 MiB total, 64 KiB per file, depth ≤3
- ≤32 root entries, ≤16 lock candidates

The archive budget is reserved *before* any move. [RAN] Over-quota quarantine is refused without discarding earlier evidence.

### 2.9 Could a non-executable output be mistaken for authorization or submission?
- [CODE] grep finds no `executable:true` in pq-18. Every result and catch path freezes `executable:false`.
- [CODE] `consumed`/`consumed_without_execution` is read only by `validateRecord` and the tests. No module imports `plan-store` except its tests and its lock-recovery helper.
- [CODE] No sign, send or mine call exists in observe, decision, proofs, signer-codec, coordinator-evidence, journal-check, evidence-files or evidence-encoding.
- **Conclusion: no present path turns a snapshot, a ready plan or a consumed record into authorization or submission.** The risk is entirely in a future connection; see F1 and F2.

## 3. Findings

| ID | Severity | Location | Finding | Remediation |
|---|---|---|---|---|
| F1 | **Medium — connection blocker** (Codex documents it in README:87) | plan-store.cjs `prepare`/`consume` | The `action` and the whole `context` (all fingerprints, head, signers) are caller-asserted. The store never re-derives the decision, and `consume` compares one caller-supplied context against another. A ready or consumed record therefore proves only that *someone* asserted it, not that the model or evidence produced it. | Before any connection, add an internal assembler that takes the frozen outputs of `observe`/`inspectEvidence`/`decide` and computes the context and action itself. At consume time, re-run the evidence and the model and require equality. Callers must not be able to pass fingerprints. |
| F2 | **Medium — connection blocker** (partly documented, PLAN-STORE.md:32) | plan-store.cjs L94–96, recordPath | Each operation has one record file. `prepare` with `replacePlanId` can replace a **consumed** record, after which the consumed attempt survives only as `previousHash`. Once connected, a consumption may correspond to a broadcast attempt, and its evidence would be lost. | Make attempts append-only, e.g. `records/<op>.<generation>.json` with the index pointing at the head. Alternatively, refuse to replace a consumed record unless its attempt is already reflected in a durable coordinator journal. |
| F3 | Low — availability | plan-store.cjs `exclusiveFile`/`checkStage` | A partially written `transaction.staging` or `<file>.staging` (crash before fsync) is refused permanently. This is fail-closed, but there is no reviewed path to abandon a stage that provably was not applied. | Add a reviewed `ABANDON-NO-EXECUTION <hash>` that archives the stage into `recovery-evidence`. Allow it only when the index and record still equal the pre-transition state. |
| F4 | Low | observe.cjs L74 | When head H is below the previous inclusion block, the inclusion is labelled `orphaned_local` rather than lagging or regressed. Impact is limited because an exact-bytes retry cannot execute twice. | Add a distinct `head_below_previous_inclusion` status and route it to wait/blocked. |
| F5 | Low — availability | coordinator-evidence.cjs L35 + decision.cjs L34 | When the operation is itself a `revokeSpend`, its own coordinator record sets `cancellation`. A revocation therefore always routes to `review_revocation` and never to an exact retry of its own bytes. | Exclude the operation's own record (by id/digest) from cancellation, and allow an exact revocation retry under the same relay rules. |
| F6 | Info — design statement | coordinator-evidence.cjs L27 | Completeness queries only slots {0,2}. That is correct for 2-of-3 by pigeonhole, but it relies on single-instance signer stores and record-before-sign. | State the assumption in REORG-DESIGN. Add a test showing that a (0,1) or (1,2) intent is caught through the queried slot. |
| F7 | Info | observe.cjs ancestry | Canonicality is trusted to the provider's index (no parent linkage). Documented. | If more than one provider is used later, require agreement or verify the header chain from checkpoint to H. |
| F8 | Info | signer-intent.cjs | `retained:true` covers both "retained" and "never used at/above the floor". This is safe with the current consumers, because transfer needs a matching digest and absence means no revocation. | Split into `coverage:'retained'|'absent'|'pruned'` before adding more consumers. |
| F9 | Info | plan-store.cjs `inventory` | A cooperating process creating a `*.owner-*` temp (e.g. lock review during a live session) causes a transient `unknown store artifact` refusal. This is fail-closed. | Document it or tolerate recognized owner-temp names. |

No Critical or High findings. Review-04 qualifications C4 (floor exception deferred), C6 (completeness = coordinator records + current response from each signing slot) and C12 (receipt bound to the inclusion block) are reflected in the code as Codex described. [CODE]

## 4. Untested claims and gaps
- [UNTESTED] Power loss and real reboot, including whether directory fsync ordering holds on APFS and ext4. Network or cloud-synced filesystems (placement refuses them).
- [UNTESTED] A real JSON-RPC provider, deep reorgs on a live chain, pending-pool observation (`pendingRelay` is always unknown, so relay replacement stays unsupported).
- [CODEX-only before this review; now RAN] The 152 checks. Real child exits and one SIGKILL only.
- Open per Codex: F02-06 and the C4 floor exception.

## 5. Blockers before any connection
1. F1: model-derived context, with re-derivation at consume.
2. F2: append-only attempt evidence.
3. Power-loss and reboot evidence for the staged commit and the PQ-17 locks.
4. Pending-pool observation, or keep relay replacement unsupported.
5. Explicit F6 assumption and test.
6. F02-06 closed.

## 6. Smallest next disconnected step
Build a **disconnected plan assembler** (new module plus tests, still `executable:false`, no RPC or signing). It should:
- take the frozen outputs of `observe` (synthetic fixtures), `inspectEvidence` and `decide`
- derive the plan-store context and action itself, with no caller-provided fingerprints
- at consume, re-run evidence and model and require identical context and action

Pair it with append-only per-generation attempt records (F2), plus a regression test that replacing a consumed plan preserves the earlier attempt bytes.

F3–F5 can follow as small independent patches.
