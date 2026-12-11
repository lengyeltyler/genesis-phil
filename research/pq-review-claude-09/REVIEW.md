# Claude review 09 — registered current journal, separate directories, no-op revisions (post review 08)

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-11 UTC.
Branch `research/pq18-recovery-progress`, commit `bc6b2c605229a9134c1d28f8ce2d383f27134e1a`. The working tree was clean apart from this new directory.
Scope: review only. Implementation files and original results were preserved. Reruns used a disposable copy, which has been deleted. No real registration or migration, no real secrets, no signing, broadcasting or execution.
**Not a production certification. R7-1 adoption, F1, F2 and F02-06 stay open.**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (73 entries: pq-18 `.cjs`, `.md`, `results/*.json`, `results/*.sha256`, and `../ROADMAP-STATUS.md`).
- **[RAN]**: executed by Claude.
- **[CODEX]**: reported by Codex and not reproduced.
- **[UNTESTED]**: tested by nobody.

## 0. Integrity
- [RAN] `results/current-revision-review.sha256`: 50/50 match. It does not include `../ROADMAP-STATUS.md`; my manifest does. `results/source-sha256.json`: 31/31 match. The 30 pinned PQ-16/PQ-17 files: 30/30 match.
- [RAN] Against my review-08 manifest, 9 entries changed: ../ROADMAP-STATUS.md, README.md, SEALED-JOURNAL-STORE.md, coordinator-evidence.cjs, sealed-fixtures.cjs, sealed-journal-store.cjs, sealed-journal-tests.cjs, results/sealed-journal-tests.json and results/source-sha256.json. New: CLAUDE-NEXT-REVIEW.md, JOURNAL-REGISTRATION.md, REVIEW08-RESPONSE.md, journal-registration.cjs and results/current-revision-review.sha256.
- [RAN] All original `results/*-tests.json` remain darwin records.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5)

| Suite | Codex | Claude | Class |
|---|---|---|---|
| sealed-journal-tests | 36 | **36 pass** | Actual collector, synthetic MPT provider; actual scanner/assembler on fixture-exported snapshots; labelled authenticated malformed fixtures |
| sealed-crash-tests | 4 | **4 pass** | Real child exits at 4 boundaries |
| evidence-tests | 33 | **33 pass** | Actual scanner |
| assembler-tests | 32 | **32 pass** | Actual acquisition; no ready plan |
| inclusion-tests | 32 | **32 pass** | Pure transitions and refusal |
| assembler-flow-tests | 14 | **14 pass** | **Private acquisition stand-ins** |
| tests (observation/model) | 66 | **66 pass** | Actual collector/model |
| authority-tests | 13 | **13 pass** | Disposable registration |
| plan-tests | 54 | **54 pass** | Plan store |
| plan-crash-tests | 27 | **27 pass** | Real child exits, one SIGKILL |

**All 311 checks reproduce.** The 160 checks Codex labels "prior" were rerun here against current code.

## 2. Verified code facts

### 2.1 Registration supplies the store path
- [CODE] `journal-registration.register` performs these steps:
  - holds the source `recovery.guard` and `service.lock` (purpose `sealed-journal-registration`)
  - checks that metadata equals the binding and that the authority marker is valid
  - resolves the sealed directory with `privatePath`; it must not be inside the source root
  - opens the store under the exact scope
  - requires the store's current record to be revision 1 with `lastInclusion:null`
  - requires the legacy journal to be unobserved, with no receipt, state `submission_unknown`/`submitted`, and the same tx hash
  - creates `pq18-journal-registry/<op>.json` exclusively (`wx`), with fsync of the file, the directory and the root
  There is no replace or migrate API ([RAN] overwrite refused).
- [CODE] The scanner (`coordinator-evidence` L54–60) takes the store directory **only** from the registry file, validated against session, authority store and operation. There is no caller path parameter.

### 2.2 Authentication, snapshot equality and recheck
- [CODE] For each registered operation the scanner:
  - opens the store, which authenticates the current record at open
  - calls `snapshot()`, which takes the store lock, refuses a pending stage and returns the authenticated record and envelope
  - requires the exported `pq18-journal-snapshots/<op>.json` to deep-equal the current envelope
  - requires the current journal's hash to equal the legacy journal's hash
  - uses the authenticated current journal as material
  Before returning, it re-inventories the registry and snapshot directories (L86) and reopens each store to compare fingerprints (L87). The registry, snapshot and store fingerprints are folded into the journal fingerprint, and therefore into the snapshot token that the assembler compares across both scans.
- [RAN] An exported revision-1 snapshot, or the previous revision, is refused while the store is newer. Altered sealed bytes are refused. A snapshot for another operation is refused. A sealed snapshot in an unregistered source is refused.
- [CODE] Missing or extra registry/snapshot entries (L28), a registry without authority (L29), a pending store stage (`snapshot()` calls `unstaged()`), and a store change during the scan (L87) all fail closed. These paths are **code-verified only, with no test** (R9-3).

### 2.3 Legacy `journal/` stays old-format
- [CODE] L52 requires `journal/<op>.json` to have schema `Phil.PQ11.SubmissionJournal.v1`, so new formats there are refused. Registry and snapshots live in separate root subdirectories, which PQ-16/PQ-17 code does not inventory (verified in review 08 via grep; `pq-17` reads only `journal/`).
- [RAN] The legacy journal stays readable, and a sealed replacement in `journal/` is refused. **Live adoption is not enabled.**

### 2.4 No-op observations
- [CODE] `advance` compares `hash(derivedJournal)` with `hash(current.journal)` and returns `{unchanged:true}` **before** the revision-cap check, sealing and staging.
- [RAN] Unchanged observations preserve exact bytes, including at the cap. Real changes still go through the staged transition.

### 2.5 New transition tests (R8-5)
- [RAN] Authenticated staged originalTransaction and lostInclusion inconsistencies are refused, alongside the existing scope, revision and previousHash cases. Wrong-operation and unregistered-source cases are tested at scanner level.

### 2.6 Disconnection
- [CODE] `journal-registration` imports only evidence-files, the PQ-17 lock, plan-authority, the sealed store and journal-check. There is no send, sign, mine or broadcast path. Its only writes are the registry file and its directories.
- [CODE] Real `pendingRelay` is still always unknown. Every output is `executable:false`.

## 3. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R9-1 | **Medium — adoption blocker** (partly within the documented whole-store rollback limit, but cheaper and fixable) | sealed-journal-store scope; journal-registration | A sealed store has **no unique identity**. Its authenticated scope is `{session, authorityStoreId, operationId, binding}`, which is identical for every store initialized for that operation, and the registry binds only a *path*. Re-initializing a fresh revision-1 store for the same scope needs only the password and a copy of the unobserved legacy record, not any backup. Placing that store at the registered path, together with its own snapshot, passes every check, and the operation is assessed as never included again. | Generate a random `journalStoreId` at `initialize`, include it in the authenticated scope (record and stage) and in the registration, and have the scanner require it. Path substitution with a fresh store then becomes a detectable mismatch. Whole-store rollback of the *same* store remains a documented limit. |
| R9-2 | Low — design/availability | snapshots | Nothing updates the exported snapshot. `advance` writes only the store, and snapshots are written only by fixtures. Every legitimate state change therefore makes the scanner refuse that operation, and the whole source scan, until an undefined re-export happens. The snapshot also adds little integrity once the scanner reads the store directly: its value is as a second-location witness that catches rollback of only one copy. | Either define an export primitive under the source guard, with an explicit "export pending" state (store revision n+1 with snapshot n and a matching `previousHash`, which fails closed but can be recovered), or replace the snapshot with a monotonic witness and document what it detects. |
| R9-3 | Low — test gap | coordinator-evidence L28/L29/L57/L86/L87 | The fail-closed paths exist in code but have no scanner-level test: missing registry or missing snapshot, an extra snapshot, a pending store stage, a store advanced between the first read and the L87 recheck, and **rollback of the store alone** (store back at revision 1 while the snapshot is newer). | Add these tests. Include store-only rollback, because that is the case the snapshot uniquely detects. |
| R9-4 | Low — cost (R8-4 grows) | scanner | Each registered operation now costs 4 scrypt unseals per scan (open, snapshot, recheck open, recheck snapshot), so 8 per assembler round. This compounds R8-4. | Authenticate once per open handle and keep the handle across the recheck. Pursue the per-session KDF (R8-4). |
| R9-5 | Info | registration | Interruption between creating the directory and writing the registry, a torn registry file, or a stale `sealed-journal-registration` guard all fail closed with no reviewed recovery (documented). A single registry/snapshot mismatch blocks the **whole** source scan, which is consistent with the completeness model. | Covered by the open setup-interruption policy. Add a crash test once a recovery path exists. |

Lock ordering [CODE]: scan takes source guard/service, then the journal action-lock, then the store guard and store lock. Registration takes source guard/service, then the store lock. `advance` takes only store locks. There is no cycle. PQ-17 `acquire` is non-blocking, so a concurrent writer makes the scan unavailable rather than letting it block.

Still open (unchanged): R8-4 KDF cost, R8-6 shared AAD, R8-7 recovery-guard takeover, setup interruption, registry/snapshot missing-data policy, whole-store/source rollback, execution lease, pending pool, inner SLH-DSA validation, custody, provider canonicality, physical durability, F3/F4/F5, R6-5/6/7, R7-4/5/6, and F02-06.

## 4. Assessment of the stated claims
- **The source registration, not the caller, supplies the store path:** confirmed [CODE].
- **The scanner authenticates the current record, requires snapshot equality and rechecks before returning:** confirmed [CODE]; equality and rollback [RAN].
- **Restoring revision 1 or the previous snapshot is refused while the store is newer:** confirmed [RAN]. Whole-store/source rollback is not solved, as stated, and R9-1 shows that a *fresh* store at the same path counts as that kind of rollback today.
- **Legacy `journal/` stays old-format, with separate directories:** confirmed [CODE/RAN]. Adoption is blocked.
- **Unchanged observations do not consume revisions, including at the cap:** confirmed [CODE/RAN].
- **The new refusal tests exist and pass:** confirmed [RAN].
- `ROADMAP-STATUS.md` and REVIEW08-RESPONSE.md make no adoption or production claims [CODE].

## 5. Smallest next disconnected step
**Give each sealed journal store a unique authenticated identity (R9-1) and test the scanner's existing fail-closed paths (R9-3).**
- Add a random `journalStoreId` to the sealed scope (record, stage, metadata) and to `JournalRegistration`. The scanner requires equality.
- Tests:
  - a fresh revision-1 store at the registered path is refused
  - store-only rollback is refused
  - a missing or extra snapshot or registry entry is refused
  - a pending stage makes the scan unavailable
  - an advance between the read and the recheck is refused
Disposable fixtures only. Define the snapshot export/"export pending" policy (R9-2) before any export path exists.
