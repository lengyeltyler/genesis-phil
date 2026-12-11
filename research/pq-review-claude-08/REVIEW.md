# Claude review 08 — review-07 containment fixes and the sealed journal store

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-11 UTC.
Scope: review only. Nothing in `research/pq-18/` or `ROADMAP-STATUS.md` was modified, and the original results and manifests were preserved. No real source was registered or migrated, no real locks were cleared, no real keys were read, and nothing was signed or broadcast.
**Not a production certification. R7-1 adoption, F1, F2 and F02-06 are not closed.**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (68 entries: all pq-18 `.cjs`, `.md`, `results/*.json`, `results/*.sha256`, plus `../ROADMAP-STATUS.md`).
- **[RAN]**: executed by Claude in a disposable copy.
- **[CODEX]**: reported by Codex and not reproduced.
- **[UNTESTED]**: tested by nobody.

## 0. Integrity
- [RAN] `results/sealed-review.sha256`: 46/46 match. `results/source-sha256.json`: 30/30 match. The 30 pinned PQ-16/PQ-17 files: 30/30 match.
- [RAN] Against my review-07 manifest, 11 entries changed: INCLUSION-JOURNAL.md, README.md, assembler-tests.cjs, coordinator-evidence.cjs, decision.cjs, inclusion-tests.cjs, tests.cjs, and results assembler-tests/inclusion-tests/isolated-tests/source-sha256.
  - New files: REVIEW07-RESPONSE.md, SEALED-JOURNAL-{STORE,RESULTS,NEXT}.md, sealed-journal-store.cjs, sealed-journal-tests.cjs, sealed-crash-tests.cjs, sealed-crash-worker.cjs, sealed-fixtures.cjs, and their result/manifest files.
- [RAN] All original `results/*-tests.json` remain darwin records. My runs wrote only to the disposable copy, which has been deleted.
- Note: the request lists observation/model 66 as "unchanged earlier". In fact `decision.cjs`/`tests.cjs` changed for R7-2, and that suite was rerun by Codex in the containment step. My rerun covers the current code either way.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5)

| Suite | Codex | Claude | Class |
|---|---|---|---|
| sealed-journal-tests | 26 | **26 pass** | Actual collector over synthetic MPT provider; real scanner/assembler on an *exported* envelope; some deliberately malformed authenticated fixtures; simulated interruptions |
| sealed-crash-tests | 4 | **4 pass** | Real child exit at afterStage/afterTemp/afterRecord/afterClear |
| evidence-tests | 33 | **33 pass** | Actual scanner |
| assembler-tests | 32 | **32 pass** | Actual acquisition; no ready plan |
| inclusion-tests | 32 | **32 pass** | Pure transitions plus scanner refusal of unsealed records |
| assembler-flow-tests | 14 | **14 pass** | **Private acquisition stand-ins**, fabricated `clear_local` |
| tests (observation/model) | 66 | **66 pass** | Actual collector/model; head-behind guard |
| authority-tests | 13 | **13 pass** | Disposable registration |
| plan-tests | 54 | **54 pass** | Plan-store persistence |
| plan-crash-tests | 27 | **27 pass** | Real child exits, one SIGKILL |

**All 301 checks reproduce.** Never tested by anyone:
- Physical power loss and real reboot.
- Interrupted initialization, guard publication, quarantine or recovery.
- Stale recovery-guard takeover.
- Torn-stage abandonment.
- A live provider and pending pool.
- A positive ready flow on real evidence.

## 2. Verified code facts

### 2.1 Containment fixes
- **R7-3** [CODE] `coordinator-evidence` L14 requires `authority` keys to be exactly `storeDirectory storeId`. L23 spreads `authority` first and applies `directory: root, binding` last. [RAN] Directory and binding overrides and the copied-root case are refused, and the copied root with valid fields is scanned at its *actual* path.
- **R7-2** [CODE] `decision.cjs` L22 validates `inclusion.previous` and returns `blocked/head_below_previous_inclusion` before the missing-receipt, invalid, retry, revocation and release branches. [RAN] Retry, revocation and release are each blocked; equal height does not trigger the guard; the actual collector observing a head behind the inclusion blocks even with a stand-in clear pending pool.
- **R7-1 containment** [CODE] L48 refuses any on-disk `ObservationJournal.v1` before use. A sealed envelope is decoded at L49, and any decode failure throws, making the whole scan `unavailable`. There is **no unsealed fallback.**

### 2.2 Keyed binding and authentication before use
- [CODE] Envelope format: `{schema:'Phil.PQ18.SealedJournal.v1', encrypted: PQ16 seal}`. PQ16 seal uses scrypt (N=32768, per-record salt) and AES-256-GCM with a fixed AAD `Phil.PQ16.EncryptedRecord.v1`.
- [CODE] `decode` checks the envelope's exact keys and size limit *before* unsealing. After unsealing it checks exact keys `schema scope revision previousHash journal`, the record schema, `scope` deep-equal to the expected `{sourceSessionId, authorityStoreId, operationId, binding}`, the revision range (1 implies `previousHash:null`), and `I.validate(journal, binding)`.
- [CODE] The scanner decodes only when the source has a valid authority marker, using `authorityStoreId = registeredAuthority.storeId` and `operationId = op.id` from the authenticated PQ-16 operation record. It then re-checks request, digest, method and hash against that record.
- **Assessment:** authentication happens before any field is used. Substituting another operation, session, store or binding, or an unsealed or plain record, is refused [CODE].
  - [RAN] covers this at decode level (wrong session, store or operation; tampered tag; unknown version; plain journal) and at scanner level (an altered sealed tag).
  - Scanner-level substitution from another operation, and a sealed envelope in an unregistered source, are covered by code only (R8-5).

### 2.3 Immutable transaction, retention and revision invariants
- [CODE] `transition(old, next, priorHash)` requires:
  - the same scope
  - revision +1
  - `previousHash = hash(old envelope)`
  - unchanged `binding raw hash data method request digest`
  - a retained `lastInclusion` once one exists
  `I.advance` and `I.validate` additionally bind `lastInclusion.transactionHash` to the original hash. The writer can only `initialize` from an unobserved legacy record via `begin`, or `advance` from a scoped actual-collector observation. There is no arbitrary write API.
- [CODE] Revision cap 64, record 512 KiB, stage 3 MiB, metadata 32 KiB. Exhaustion refuses without eviction ([RAN] revision cap).

### 2.4 Stage validation after each partial commit
- [CODE] The stage is an authenticated `JournalTransition.v1` containing the full before/after envelopes. `stage()` performs these checks:
  - unseals the stage and both records
  - runs `transition(before, after, hash(before))`
  - requires the current record to equal `before` or `after`
  - requires any temporary file to equal `after`
- [CODE] `finish` is idempotent from each boundary:
  - afterStage: writes temp
  - afterTemp: temp already verified
  - afterRecord: temp absent, so it is rewritten from `after` and renamed over identical bytes
  - afterClear: nothing pending
- [CODE] Roll-forward requires `RECOVER-SEALED-JOURNAL <stage sha>`.
- [RAN] Covered: all four simulated boundaries, all four real child exits, authenticated scope/revision/previousHash inconsistencies refused, and a torn stage preserved and blocking.

### 2.5 Stopped-lock quarantine and quotas
- [CODE] `reviewLock`, under the store's recovery guard, hashes data plus lock bytes. It is eligible only for `lock==='journal.lock'`, purpose `sealed-journal-operation`, and a PQ-17 stale classification. `quarantineLock` re-reviews under the guard, requires the exact id and confirmation, checks archive capacity (≤32 entries, each ≤64 KiB, private regular files), writes the review manifest, moves the lock with a hash check, and re-checks data.
- [RAN] Live and unknown locks are refused and preserved.

### 2.6 Disconnection
- [CODE] `sealed-journal-store` imports only PQ-16 storage, PQ-17 lock, evidence-files and inclusion-journal.
- [CODE] grep finds no send, sign, mine, broadcast or unlock references in any pq-18 runtime module. `sealed-journal-store` is imported by `coordinator-evidence` and by tests and fixtures only.
- [CODE] Real `pendingRelay` is still always unknown, so no real plan can become ready. Every output is `executable:false`.

## 3. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R8-1 | **Medium — adoption blocker** (rollback documented; this consequence is not) | coordinator-evidence L49; sealed-journal-store | The scanner accepts **any** authenticated revision. Restoring an older exported envelope, in particular **revision 1** (`lastInclusion:null`, never observed), passes every check, and the operation is again assessed as never included. That recreates the lost-inclusion condition (R6-2) the sealed store was built to prevent. It is blocked today only because pending state is unknown. | Make the latest revision authoritative. For example: the scanner reads the registered standalone store (path bound in the authority marker or a source-side index) and requires the exported envelope hash to equal the store's current record hash. Alternatively, record a monotonic minimum revision per operation in the authoritative plan store and refuse lower revisions. Add a rollback-to-revision-1 test at scanner level. |
| R8-2 | **Medium — adoption hazard** | coordinator-evidence L48–49 vs pq-17 `workflow.cjs` L74, `recovery.cjs` L39 | Sealed envelopes are read from the source's `journal/<id>.json`, the same files PQ-17 unlock/recovery parse with the PQ11 schema check. Exporting an envelope into a *live* legacy source would make that wallet's unlock and recovery fail closed for the whole session. The docs say only that adoption isn't wired. | Before any export into a source: use a distinct versioned source-session format that legacy code refuses at open, or a separate directory such as `journal-sealed/`. Add an explicit "never export into a legacy session" warning to SEALED-JOURNAL-STORE.md. |
| R8-3 | Low — availability | sealed-journal-store `advance` | Every `advance` commits a new revision even when the observation leaves the journal unchanged (e.g. repeated `submission_unknown`). Routine re-observation therefore exhausts the 64-revision cap with no new information, and the cap is permanent. | Skip the commit (return the current revision) when the derived journal deep-equals the current one. Or count only state-changing revisions. |
| R8-4 | Low — availability/cost | PQ-16 seal/unseal reuse | Each unseal runs scrypt N=32768 (~32 MiB). A scan unseals every sealed journal, the assembler does two scans per round, and store recovery does 4 unseals. Scan cost grows linearly with sealed journals (up to 10,000), with no session-wide cap. | Derive a per-session key once (scrypt, then HKDF subkeys per record type) in a future format version, and cap sealed journals per scan. |
| R8-5 | Low — test gap | tests | Code exists, but no test covers: (a) a staged change of the original transaction fields or loss of the retained inclusion (L14); (b) a scanner reading op 1's valid sealed envelope at `journal/2.json`; (c) a sealed envelope in an unregistered source. | Add these three tests (authenticated malformed fixtures are fine, labelled as such). |
| R8-6 | Info — domain separation | PQ-16 seal | All PQ-16-sealed types share one fixed AAD. Separation relies on each reader's strict inner schema and exact keys, which I verified for journal record, stage and transition. | In a future format, bind the record type and scope hash into the AAD. |
| R8-7 | Info | sealed-journal-store `locked`/`inventory` | No stale `recovery.guard` takeover exists, so a crash while holding the guard (between guard and lock, or during quarantine) wedges the store (documented). A contending handle's `journal.lock.owner-*` temp file causes a transient `unknown journal artifact` refusal (fails closed). | Port the plan-store guard-takeover pattern, and tolerate recognized owner-temp names. |

R7-1/R7-2/R7-3 as reported in review 07: **R7-2 and R7-3 are fixed** [CODE/RAN]. **R7-1 is contained** (unsealed refused; keyed sealed path present) but **not closed** for adoption, because of R8-1, R8-2 and the absence of a source-format and export policy.

Still open: F3, F4 (collector label; decision guard now present), F5, R6-5/6/7, R7-4/5/6, provider canonicality, inner SLH-DSA validation, exclusive custody, pending pool, execution lease, account-wide dependency policy, power loss/reboot, and F02-06.

## 4. Assessment of the stated limits
- **Keyed integrity:** correct. Anyone holding the session password can produce valid envelopes. It is not writer attestation and not chain finality.
- **Rollback:** correct, and more consequential than the docs state. See R8-1.
- **No adoption or migration:** verified. Only test fixtures write envelopes into sources. Note R8-2 for when adoption is designed.
- **Interruption coverage:** verified as four child exits only. Initialization, guard publication, quarantine, guard takeover and torn-stage abandonment are untested or not implemented.
- **Per-operation limits only:** verified. See R8-3 and R8-4.
- **No real ready plan:** verified.
- `ROADMAP-STATUS.md` describes this accurately and does not overclaim [CODE].

## 5. Smallest next disconnected step
**An authoritative latest-revision check (R8-1), together with the no-op revision skip (R8-3).**
- The scanner must refuse a sealed envelope unless its hash equals the current record of the registered sealed store for that operation. The binding comes from the authority marker or a source-side index created under the source guard, never from the caller.
- Tests:
  - rollback to revision 1 and to revision n−1 is refused
  - a store at another path is refused
  - a pending stage in the store makes scanning unavailable
  - unchanged observations do not consume revisions
Keep everything on disposable fixtures. Design the separate source-format/journal directory (R8-2) before any export path exists.
