# Claude review 25: sibling locks in disposable fixtures

Review only. I did not modify any reviewed code. I used only new throwaway fixtures under the VM's private temporary directory. There were no live paths, runtime locks, recovery, migration, signing, broadcast, execution or export. This is not a production certification.

## 1. Revisions

| Item | Value |
|---|---|
| Remote `research/pq18-recovery-progress` (`git ls-remote`) | `d7fe9cac58c430418dec39c7df7597155ff34f33` |
| Fresh disposable clone HEAD | `d7fe9cac58c430418dec39c7df7597155ff34f33` (parent `27895922b4d09d7b2b9fcbf6ee1751b33d9c0b54`) |
| Old Mac checkout | `68533dbf2efd3bf673f5295b2baa211dcf9a4a18` (stale; holds only untracked review directories) |
| VM test copy | Mac research tree with the 12 differing `.cjs` files overlaid from d7fe9ca. All 169 tracked runnable `.cjs` files match the clone (sorted aggregate `0fdcc2ad…8d63`). Transfer sha256 `298af8e7…e95d`; every 12 KB chunk was hash-checked on arrival. |

## 2. Integrity

| Check | Result |
|---|---|
| `pq-18/results/current-revision-review.sha256` | 93/93 OK |
| `pq-18/results/source-sha256.json` (run from `research/`) | 48/48 OK |
| 30 baseline pins | 30/30 OK |
| `../pq-review-claude-24/pq18-reviewed.sha256` against 2789592 | 122 OK, 11 changed (the same docs, code and results set as reviews 23 and 24) |
| Nine committed review-24 files against the hashes recorded on the Mac | 9/9 identical |
| Preserved review-22, 23 and 24 files on the Mac against this manifest | 26/26 OK |
| New manifest `pq18-reviewed.sha256` | 143 entries, sha256 `a5c06095b0570c3c68030018f7f84a32cbaaa725970b1cdbbda35fb2f667078a` |

**Runtime imports**
- `journal-v3-disposable.cjs` is imported only by `journal-v3-inventory.cjs`, the inventory tests and Claude probes.
- No file outside `research/` references any `journal-v3-*` module.
- `journal-v3-bundle.cjs` is unchanged since 2789592 and does not import the disposable module. Its `generation` hold token is untouched.

Sources read: `REVIEW24-RESPONSE.md`, `JOURNAL-V3-PROPOSAL.md` § "Review 24 — sibling lock in disposable fixtures", the full `journal-v3-disposable.cjs`, and the diffs of the inventory and its tests.

## 3. Reproduction (counts only)

Platform: Linux aarch64, non-root uid 1001, umask 0022, kernel 6.8.0-149, ext4 temporary directory, Node v22.23.5. `mkfifo`, `ps`, `strace` and `/proc` were available. Every suite ran from the repository root with the PQ-01 and PQ-07 `node_modules` linked read-only.

| Suite | Mac (Codex) | Claude (Linux) |
|---|---|---|
| journal-v3-inventory | 84 | **84** |
| journal-v3-bundle / stage / codec | 44 / 90 / 36 | **44 / 90 / 36** |
| exact-bytes / tests.cjs | 26 / 66 | **26 / 66** |
| *Fresh-on-Mac subtotal* | *346* | ***346*** |
| Eleven prior suites (assembler-flow is the synthetic ready flow with a fabricated clear pool: 14) | 284 | **284** |
| **Total** | **630** | **630**; 616 excluding the synthetic flow |

- **Skips:** none (`skipped: []`). The three "skip" matches are test names.
- **Simulated metadata:** only the inventory `timingTrials` (4 × 40, `simulated equal`). All three special bits were real `chmod` results (`modeEvidence: filesystem`).
- **Measurements (separate from counts):** 190/200 rewrites left timestamps unchanged; minimum ctime step 1 ms; unpinned inode reuse 50/50.
- 0 failures; all 17 suites exited 0.
- Claude's count at the parent was 614; the +16 are all in the inventory suite (68 → 84).

## 4. Task 1: lock creation, identity and checks

Results come from code reading and probe section A, identical across three runs.

**Exclusive creation.** The open uses `O_RDWR|O_CREAT|O_EXCL|O_NOFOLLOW|O_NONBLOCK`, mode 0600.
- `/proc/self/fdinfo` shows the retained descriptor with flags `02504002`: RDWR, NONBLOCK, NOFOLLOW, LARGEFILE, CLOEXEC. `O_EXCL` is not retained in fdinfo by design.
- A second process gets `EEXIST`.
- When a foreign `<root>.lock` appears between `mkdtemp` and the claim, creation returns `unavailable`. The foreign file is preserved byte for byte, the new root is removed, and the fd delta is 0.

**Placement.** `<root>.lock` is a sibling in the real temporary directory and is not inside the root. The root tree does not contain the sibling's name. Note the layout already has in-tree slots named `source/service.lock` and `store/journal.lock`; they are unrelated to the sibling (R25-6).

**Mode and umask.** The lock is exactly 0600, a regular file, one link, owned by the current user.
- Children with umask 022, 077 and 000 create 0600 locks.
- With umask 0277, creation fails closed (`unavailable`) with no leftovers, because the open yields 0400 and the check requires exact 0600 (R25-5).

**Nonce bytes.** The file is exactly 16 bytes, and two fixtures' nonces differ. The nonce is not reachable from the handle (keys: `root`) or from the pins (`name, directory, dev, ino, birthtimeNs, held`).

**Held descriptor.** The `/proc` descriptor's `fstat` dev, ino and birthtime equal the path's. Creation adds exactly 7 descriptors (6 directory pins plus the lock); disposal removes 7.

**Check placement**, from strace around one clean `observeInventory` (`claude25-strace-order.json`):
1. lock `fstat(fd)`, `pread(fd)` (nonce), `lstat(path)`
2. then 7 scan opens, …, the last scan close
3. then lock `fstat`, `pread`, `lstat` again

So the lock is sampled before enumeration and after all scan descriptors close. `writeEpoch` is sampled in the same calls (`stableWriteEpoch`).

**Separation**
- Result keys are `rows, identities`; row keys `name, type, value`; identity keys `name, dev, ino`.
- The nonce appears in neither the result JSON, the row values nor the confirmation.
- Rows are equal across write epochs 0 and 2, the model decides `unchanged`, and the confirmation shape is `REVIEW-PQ18 <hex>`.
- The bundle `generation` is unrelated and unchanged.

## 5. Task 2: independent loss, contention, cleanup and races

Each case below is injected mid-scan, either `betweenReads` (12 descriptors under the root at injection) or `finalClose` (6). Positions were checked through `/proc/self/fd`. Results are identical in three runs.

**Observed loss** (refused at the next sample): deleted, renamed away, replaced by a new inode with the same nonce, reacquired with a new nonce, nonce changed in place, extra hard link, mode 0644, mode 0400, truncated to 0, appended byte.
- At both positions: observe `unavailable`; later observe, write and dispose `unavailable`; `pinsFor` undefined.
- The tree is preserved; whatever sits at the lock path is preserved (absent, original nonce, other 16 bytes, 0 or 17 bytes); descriptors close (−7).
- A `utimes`-only change is not loss: it is accepted and disposes normally, because the identity carries no timestamps.

**Restored between samples** (5 kinds × 40 trials × 3 runs): nonce changed then restored, link then unlink, chmod 0644 then back to 0600, rename away and back, truncate then rewrite the nonce.
- **All 600 were accepted.**
- **In all 600 the lock's ctime differed from acquisition** (R25-1).
- When chmod-and-restore happens immediately after acquisition, ctime differed in only 19–23 of 200: same-tick changes on a 1 ms clock stay invisible.

**Other processes**
- A child's exclusive open gives `EEXIST`. A child's read-only read leaves the lock unchanged, and a later observation is accepted.
- A child writing 16 other bytes through the path is detected. Disposal is refused and the child's bytes are preserved.
- **Exited holder** (exit 23) and **SIGKILL holder**: both leave a tree and a sibling. The child is gone according to `ps`, and an exclusive open on the stale sibling gives `EEXIST`.
- Each holder ran in its own private temporary directory. I cleaned up only after verifying that the reported root lay inside my private directory and that the lock bytes equalled the child-reported nonce.

**Cleanup failures**
- Injected `rmSync` failure: `unavailable`; handle revoked; −7 descriptors; tree left; lock released.
- Injected `unlinkSync` failure: `unavailable`; tree removed; **lock left as a stale sibling with no handle**; −7 descriptors (R25-3; not covered by the suite).

**Release and removal races (simulated interleaving through an `fs` hook)**
- **Release race:** a foreign file took the lock path between the final `verifyLock` and `unlinkSync`. **Dispose returned `ok` and unlinked the foreign file**; our lock survived under the name it had been moved to.
- **Removal race:** a foreign directory took the root path between the root identity check and `rmSync`. **Dispose returned `ok` and removed the foreign directory**; our tree survived under its moved name.
- Both are the documented path races (R25-2).

**Writes**
- A direct write at final close is accepted with stale bytes. A wrapped write is refused.
- A deferred microtask write gives old bytes before the tick and is accepted after it.
- A wrong-handle wrapped write is accepted with stale bytes; the other handle's epoch is 2.
- A callback that deletes the lock returns normally, because the lock is checked only on entry. The next observe and dispose refuse.

**Ownership accounting**
- Every tree, sibling and auxiliary path the probe created is in a ledger with its dev and ino, written to the results files: 898 entries per run.
- Fates:
  - 413 trees and 413 locks removed by dispose
  - the rest removed by the probe only after identity verification (dev/ino, plus bytes where known)
  - 0 still present after each run
- Temporary names: 0 before and 0 after; fd delta 0.

**Probe history (harness errors, preserved in this record)**
- **v0** (sha256 `5c4c1744…67ea`) crashed: it ran `JSON.stringify` on BigInt pins. The crash left one fixture tree and its lock. I removed both after checking that the directory had no matching names before the run, that they were created by this run, owned by uid 1001, a 16-byte lock and 12 probe files.
- **v1** (`e6572b37…3ee0`; output `claude25-probe-v1-results.json`) left 6 locks whose bytes my own cases had changed (in place, truncated, appended), because its cleanup verified recorded bytes. I removed those 6 after checking that they were exactly the new names the probe listed, owned by uid 1001, with sizes 0/0/16/16/17/17 and no remaining trees.
- **v2** (`07954595…c3a7`) verifies by dev/ino after a case changes bytes. Its three runs are the cited results.

## 6. Findings

| ID | Severity | Finding |
|---|---|---|
| R25-1 | Medium (detection gap) | A lock change that is restored before the next sample is accepted: 600/600 across five kinds. Yet the lock's ctime had advanced in 600/600. Recording `ctimeNs` (and `mtimeNs`) at the end of `claim` and requiring them unchanged would make these observable on this filesystem. Two costs: same-tick changes would remain invisible (only ~10% of immediate chmod-and-restore changed ctime), and a `utimes` touch would then fail closed. |
| R25-2 | Low (documented race) | Verify-then-unlink and verify-then-`rmSync` act on paths. In simulated interleavings, dispose returned `ok` while deleting a foreign lock file and a foreign root directory. For fixtures, renaming to a unique tombstone name, re-checking dev/ino against the retained descriptor, then deleting would leave a mismatched foreign object in place under a new name rather than destroying it. |
| R25-3 | Low | An `unlinkSync` failure during disposal leaves a stale sibling with no handle. The suite covers only `rmSync` failure. Add a test that verifies and cleans the sibling as test-owned. |
| R25-4 | Info | `withFixtureWriteSync` checks the lock only on entry. A callback that removes the lock returns normally, and loss shows up at the next sample. |
| R25-5 | Info | The umask affects creation: under 0277, creation fails closed because exact 0600 is required. An `fchmod(fd, 0600)` after creation would make it umask-independent. |
| R25-6 | Info | Naming: the sibling `<root>.lock` and the layout's in-tree `source/service.lock` and `store/journal.lock` are unrelated. A distinct suffix (for example `.fixture-lock`) would avoid confusion in logs and docs. |

No finding affects runtime imports, result cleanliness, or the separation from rows, identities, the bundle generation and confirmations.

## 7. Prerequisites for fixture-only checks through decision and release

1. **A hold-scoped verifier outside the bundle.** The model (`createModel(...).acquire/decide/release`) knows nothing about disposable handles. It needs an injected, test-only callback, called at `acquire`, before the confirmation comparison in `decide`, and at `release`. It returns only pass or fail, and a failure must map to its own stale reason (for example `hold_lost`), distinct from byte staleness. The callback's inputs (nonce, lock identity, `writeEpoch`) must never enter the bundle, schema or confirmation.
2. **A snapshot of the hold at acquisition.** Record the `writeEpoch` and the lock-sample result in the model's private hold (the per-module WeakMap). `decide` and `release` then compare against them, so a change between acquire and decide is refused even when the bytes are equal.
3. **Closing the restore gap (R25-1),** or documenting it explicitly at the decision boundary.
4. **Release order:** verify the hold, then the release-time ownership checks, then disposal. Disposal must not unlink a sibling it cannot re-verify, with the tombstone approach from R25-2 preferred.
5. **Tests:**
   - loss between acquire and decide
   - loss between decide and release
   - reacquisition with identical bytes
   - an exited holder between acquire and decide
   - disposal attempted during an active hold
   - a wrong-handle verifier
   - a non-cooperating writer still passing (to document the limit)
6. **Platform matrix:** Linux ext4 (1 ms ticks) and macOS APFS, with counts, simulated metadata and measurements kept separate.

## 8. Smallest next disconnected step

Make two changes, both test-only, with no OS lock and no new dependency:

1. **Extend the lock check.** Record `ctimeNs` and `mtimeNs` at the end of `claim` and require them unchanged in `verifyLock`. Pin this with the five restore-between-samples vectors (expected refused, apart from same-tick cases) and a `utimes` vector (expected refused).
2. **Add an optional `verifyHold` callback** to the bundle model's private state, invoked at `acquire`, in `decide` and at `release`. Its only output is a distinct stale reason, never part of the bundle or confirmation. The disposable tests would pass a callback that runs `stableWriteEpoch(handle)` against the epoch recorded at acquisition.

Add the R25-3 unlink-failure test at the same time.

## 9. Gates left open

The following stay open:
- continuity through decision and release, path races and stale-owner routing
- rollback, interruptions, provider trust and inner signatures
- F1, F2 and F02-06
- execution, separate custody and physical durability
- all adoption gates

Nothing here touches live paths, runtime locks, recovery, migration, signing, broadcast, execution or export.

## Files in this directory

| File | Purpose |
|---|---|
| `REVIEW.md` | This review |
| `pq18-reviewed.sha256` | 143-entry manifest at d7fe9ca |
| `reproduced-counts.txt` | Per-suite counts |
| `claude25-probe.cjs` | Probe v2 (`07954595…c3a7`), modes `full` and `strace` |
| `claude25-probe-run1/2/3-results.json` | Three v2 runs, including the full ownership ledger |
| `claude25-probe-v1-results.json` | v1 run (6 leftovers, cleaned after verification as described) |
| `claude25-strace-order.json` | Lock-sample order around one observation |
| `claude25-inventory-tests-linux.json` | Results JSON the inventory suite wrote in the disposable test copy |
