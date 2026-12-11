# PQ-17: owner-complete locks and interrupted recovery

Addresses Claude review 02's F02-04 (incomplete lock creation) and F02-05 (host-local PID trust). The design decision and invariants are in `DESIGN.md`, and the independent PQ-16 review is in `../pq-review-claude-03/REVIEW.md`. Implemented by Claude on December 10, 2026. Research prototype only: no production-readiness claim and no contract, signature or storage-format change.

## Completed implementation

All files are **new** in `research/pq-17/`. No PQ-01–PQ-16 or review file was modified; `ROADMAP.md` received an appended section.

| File | Kind | Purpose |
|---|---|---|
| `lock.cjs` | new | Owner-complete lock protocol, identity adapters (Linux executed; macOS **not executed**), placement policy, classification, stale move, guard takeover |
| `recovery.cjs` | derived from `pq-16/recovery.cjs` (10 rules) | PQ-17 locks and classification, raised journal bound, resumable quarantine, `reviewGuard`/`takeoverGuard` |
| `journal.cjs` | derived from `pq-11/journal.cjs` (4 rules) | writer and action locks through `lock.cjs` |
| `signer.cjs` | derived from `pq-16/signer.cjs` (2 rules) | signer-state lock through `lock.cjs`; signing logic unchanged |
| `workflow.cjs` | derived from `pq-16/workflow.cjs` (3 rules) | imports only (`pq-17` journal/signer, `pq-16` storage/records/review) |
| `server.cjs` | derived from `pq-16/server.cjs` (1 rule) | imports only |
| `recover.cjs` | new | interactive CLI: read-only review, guard takeover, quarantine with exact confirmations |
| `derive.cjs` | new | single source of every derivation rule; verifies the committed copies |
| `lock-tests.cjs`, `recovery-tests.cjs` | new | tests below |
| `compatibility-tests.cjs`, `http-fixture.cjs`, `http-tests.cjs` | derived from PQ-16 (1/1/0 rules) | PQ-16 regressions run against the PQ-17 entry points |
| `integration.cjs` | derived from `pq-16/integration.cjs` (5 rules) | uses PQ-17 owner records for synthetic stale locks. **Not executed by Claude** (needs Hardhat EDR) |

The session storage format is PQ-16's, used unchanged. Pre-PQ-16 sessions are still rejected (`compatibility-tests.cjs`). A PQ-16 session with no locks present can be opened by PQ-17. Do not alternate entry points on one session: each refuses the other's live lock, but PQ-17 treats any PQ-16 lock as `legacy` and will not clear it.

## Commands (from the repository root)

```sh
node research/pq-17/derive.cjs                # derived copies match their sources + rules
node research/pq-17/lock-tests.cjs [non-local-path]   # optional path checks the placement refusal
node research/pq-17/recovery-tests.cjs
node research/pq-17/compatibility-tests.cjs
node research/pq-17/http-tests.cjs
node research/pq-17/integration.cjs            # Mac with Hardhat EDR; not yet run
node research/pq-17/server.cjs /absolute/new-local-session /absolute/chain/chain.json --create
node research/pq-17/recover.cjs /absolute/session
```

## Results (Claude's run: Linux aarch64 VM on Tyler's Mac, Node v22.23.5)

| Runner | Result | Evidence kind |
|---|---|---|
| `derive.cjs` | all 12 copies match their derivation | executed |
| `lock-tests.cjs` | **18/18** | observed: identity self-test; `fuse` mount refused; 8 contenders, 320 critical sections, 0 overlaps; exits at 4 lifecycle boundaries; SIGKILL; 3 concurrent guard takers, exactly 1 moved it. Simulated: PID reuse, previous boot, foreign host/namespace, legacy/malformed records, missing identity, darwin path rules |
| `recovery-tests.cjs` | **11/11** | PQ-16-format session with real noble SLH-DSA signer states. Crashes holding the journal, signer and service locks are recoverable after confirmation. Foreign, legacy and active owners are refused. Quarantine interrupted mid-way resumes after guard takeover. PQ-16/PQ-17 mutual exclusion holds. All wallet bytes are unchanged |
| `compatibility-tests.cjs` | 2/2 | executed |
| `http-tests.cjs` | old crash reproduced; PQ-17 server rejects malformed credentials, survives, accepts the valid token, stops cleanly | executed (stubbed workflow) |
| `integration.cjs`, PQ-16 soaks, floor tests | **not run** | require the macOS Hardhat engine; npm registry returned 403 in this environment |

Result files: `results/lock-tests.json`, `results/recovery-tests.json`, `results/compatibility.json`, `results/http-before.json`, `results/http-after.json`.

## Not completed or proposals only

- **The macOS identity adapter is unexecuted.** On the Mac, `lock-tests.cjs` and `recovery-tests.cjs` must pass before PQ-17 is used there. If `ioreg`, `sysctl` or `ps` output differs from what the parser expects, the self-test refuses to lock (safe, but unavailable).
- **Legacy (pre-PQ-17) locks have no automated clearance.** This is deliberate. Whether to provide a reviewed manual procedure is an open decision.
- **Sync detection on macOS is a path rule.** Third-party sync roots outside `~/Library/CloudStorage` are not detected.
- **Unchanged and still open:** same-host authority (F02-03), coordinator-issued checkpoints, paired rollback, reorg resolution, the gas budget, fee ceilings, and KDF/backup policy. Locks do not solve rollback or finality.
