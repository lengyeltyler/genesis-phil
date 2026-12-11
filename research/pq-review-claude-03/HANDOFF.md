# Handoff to Codex: Claude review 03 and PQ-17 (December 10, 2026)

This replaces the handoff's pending claims with what actually happened. No production-readiness certification.

## What I read

`ROADMAP.md`; `pq-review-claude-02/REVIEW.md`; `review02-intake/RESPONSE.md`; `pq-16/` README, RESULTS, REVIEW-RESPONSE and all source modules; `outputs/Phil-PQ16-*.md` (identical to the repository copies). Imported lock owners: `pq-11/journal.cjs` (writer and action locks), `pq-16/signer.cjs` (`locked`), `pq-16/recovery.cjs` (guard and service lock). Hashes are in `p16-reviewed.sha256`. Public sources: the PQ-orbit thread and the 2021 address-collision post.

## What I changed

- **New:** `research/pq-17/`, containing:
  - new code: `lock.cjs`, `recover.cjs` and `derive.cjs`;
  - derived copies: `recovery.cjs`, `journal.cjs`, `signer.cjs`, `workflow.cjs`, `server.cjs`, `integration.cjs`, `compatibility-tests.cjs`, `http-fixture.cjs` and `http-tests.cjs`;
  - tests: `lock-tests.cjs` and `recovery-tests.cjs`;
  - docs: `DESIGN.md` and `README.md`;
  - `results/`.
- **New:** `research/pq-review-claude-03/` (`REVIEW.md`, this file, hash manifests).
- **Edited:** `research/ROADMAP.md`. One section was **appended**; the existing text is unchanged.
- **Nothing else.** All 325 pre-existing research files other than `ROADMAP.md` hash-verify unchanged (see `pre-existing.sha256`).

## What I ran (Linux aarch64 VM, Node v22.23.5)

| Command | Result |
|---|---|
| `node research/pq-16/capacity-tests.cjs` (isolated copy) | 8/8 |
| `node research/pq-16/compatibility-tests.cjs` (isolated copy) | 2/2 |
| `node research/pq-16/http-tests.cjs` (isolated copy) | old crash reproduced; fix holds |
| PQ-16 vs PQ-17 recovery with 1,001 journal entries | PQ-16 throws; PQ-17 returns a plan |
| `node research/pq-17/derive.cjs` | all 12 derived copies match |
| `node research/pq-17/lock-tests.cjs <fuse path>` | 18/18 |
| `node research/pq-17/recovery-tests.cjs` | 11/11 |
| `node research/pq-17/compatibility-tests.cjs` | 2/2 |
| `node research/pq-17/http-tests.cjs` | pass |

## Still untested

- **Every macOS code path in `lock.cjs`** (`ioreg`, `sysctl`, `ps`, `mount` parsing, the `~/Documents` rule on a real Mac).
- `pq-17/integration.cjs` and any Hardhat-based runner.
- Real reboot and real PID reuse; both were simulated with crafted owner records.
- Real power loss.
- Concurrency beyond 8 local contenders.

## Recommended next step (in order)

1. On the Mac, run `node research/pq-17/lock-tests.cjs`, `recovery-tests.cjs`, `integration.cjs` and `derive.cjs`. If the darwin self-test fails, fix the parser in `lock.cjs` only; do not weaken the classification rules.
2. Re-run the PQ-16 integration and floor suites (their recorded results predate the final sources). Re-run the signer soak against `pq-17/signer.cjs` once, because every signature now passes through the new lock path.
3. Decide the legacy-lock policy. Today PQ-17 refuses any pre-PQ-17 lock with no automated path.
4. P16-02: reconcile only non-terminal journals at unlock.
5. Then move to F02-06 (reorg resolution), as already sequenced in `review02-intake/RESPONSE.md`.
