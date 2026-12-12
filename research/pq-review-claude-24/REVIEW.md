# Claude review 24: cooperative writes during disposable scans

Review only. I did not modify any reviewed code. Every fixture was a throwaway directory created by `createDisposable` and removed by `disposeDisposable` in `finally`. There were no live wallets, real locks, recovery actions, migration, signing, broadcast, execution or export. This is not a production certification.

## 1. Revisions

| Item | Value |
|---|---|
| Remote `research/pq18-recovery-progress` (`git ls-remote`) | `27895922b4d09d7b2b9fcbf6ee1751b33d9c0b54` |
| Fresh disposable clone HEAD | `27895922b4d09d7b2b9fcbf6ee1751b33d9c0b54` (parent `2cfa88fa5859f651dc2259cac2ab4ea86bab5b2a`) |
| Old Mac checkout | `68533dbf2efd3bf673f5295b2baa211dcf9a4a18` (stale; holds only untracked review directories) |
| VM test copy | Mac research tree with the 12 differing `.cjs` files overlaid from 2789592. All 169 tracked runnable `.cjs` files match the clone (sorted aggregate `dc781e71…be6a`). Transfer tarball sha256 `9a9932fb…2332`. |

## 2. Integrity

| Check | Result |
|---|---|
| `pq-18/results/current-revision-review.sha256` | 92/92 OK |
| `pq-18/results/source-sha256.json` (run from `research/`) | 48/48 OK |
| 30 baseline pins | 30/30 OK (list sha256 `44e34a33…0497`) |
| `../pq-review-claude-23/pq18-reviewed.sha256` against 2cfa88f | 113 OK, 11 changed, 0 missing |
| Eight committed review-23 files against the Mac originals | 8/8 identical, including both probes and their outputs |
| Preserved review-22 and review-23 files on the Mac against this manifest | 17/17 OK |
| New manifest `pq18-reviewed.sha256` | 133 entries, sha256 `6be5265ddeb3cfdc91e15b3c3ae1c74a7c82f66149d31e68af8f47735815c8b7` |

The 11 entries that changed are the same set as in review 23:
- docs: `../ROADMAP-STATUS.md`, `../ROADMAP.md`, `CLAUDE-NEXT-REVIEW.md`, `JOURNAL-V3-PROPOSAL.md`, `README.md`
- code: `journal-v3-disposable.cjs`, `journal-v3-inventory.cjs`, `journal-v3-inventory-tests.cjs`
- results: the three results files

The new manifest is the review-23 list plus `REVIEW23-RESPONSE.md` and the eight review-23 files.

**Probe v2 scope.** The review-23 probe v2 output is cited only for its section E. Its other sections were already superseded or unchanged, as stated in review 23.

**Runtime imports**
- `journal-v3-disposable.cjs` (now also exporting `stableGeneration` and `withFixtureWriteSync`) is imported only by `journal-v3-inventory.cjs`, the inventory tests and Claude probes.
- No file outside `research/` references any `journal-v3-*` module.
- The bundle has its own `generation`, a module-local Number hold token in `journal-v3-bundle.cjs`. It is unrelated to the fixture counter and does not import the disposable module (R24-5).

Sources read: `REVIEW23-RESPONSE.md` (R23-1 to R23-6), `JOURNAL-V3-PROPOSAL.md` § "Review 23 — cooperative writes during one disposable scan", and the diffs of the three code files from 2cfa88f.

## 3. Reproduction (counts only)

Platform: Linux aarch64, non-root uid 1001, kernel 6.8.0-149, ext4 temporary directory, Node v22.23.5, `ulimit -n` 524288. `mkfifo`, `ps`, `strace` and `/proc/self/fd` were available. Every suite ran from the repository root with the PQ-01 and PQ-07 `node_modules` linked read-only.

| Suite | Mac (Codex) | Claude (Linux) |
|---|---|---|
| journal-v3-inventory | 68 | **68** |
| journal-v3-bundle / stage / codec | 44 / 90 / 36 | **44 / 90 / 36** |
| exact-bytes / tests.cjs | 26 / 66 | **26 / 66** |
| *Fresh-on-Mac subtotal* | *330* | ***330*** |
| snapshot-classifier / evidence / store-identity / sealed-crash | prior | 26 / 33 / 13 / 4 |
| assembler / sealed-journal / authority / inclusion | prior | 32 / 36 / 13 / 32 |
| plan / plan-crash | prior | 54 / 27 |
| assembler-flow (synthetic ready flow, fabricated clear pool) | prior | 14 |
| *Prior subtotal* | *284* | ***284*** |
| **Total** | **614** | **614**; 600 excluding the synthetic flow |

- 0 failures. All 17 suites exited 0. Claude's count at the parent was 603; the +11 are all in the inventory suite (57 → 68).
- Skips: none. The inventory results report `skipped: []`. The three "skip" matches are test names: two in stage, one in plan.
- No `phil-inventory-*` or `claude24-*` leftovers were found before or after the runs.

## 4. Platform measurements (separate from counts)

| Measurement | Claude ext4, suite `measure()` | Notes |
|---|---|---|
| Same-size rewrites with ctime and mtime unchanged | 187/200 | Review 23: 187–189/200. Mac (response): 0/200. |
| Minimum positive ctime step | 1,000,000 ns | Mac: 37,625 ns |
| Unpinned inode reuse (files / dirs) | 50/50 / 50/50 | — |

**Mode coverage (`modeEvidence`)**
- On this Linux ext4 mount, all three special bits are set by a real `chmod` and refused: `4000`, `2000` and `1000` are each reported as `filesystem`.
- On the Mac, sticky was real while setuid and setgid were simulated through an lstat mask (per the response).
- The probe also set 6600 and 7600 for real; both were refused.

## 5. Task 1: per-handle generation

This section is code reading plus probe section A (three runs, identical results).

| Event | Generation / result |
|---|---|
| New handle | `0` |
| Changing write | `2` |
| Identical-bytes write | `4`; a later observation is accepted (a completed write before a new scan is allowed) |
| Callback throws | Original error propagates (`fixture failure`); generation `6` |
| Callback returns a value | `unavailable` after the side effects ran; generation `8` |
| Non-function argument | `unavailable`; generation unchanged (`8`) |
| Inside a write: `stableGeneration`, `observeInventory`, nested `withFixtureWriteSync` (inner callback **not** run), `disposeDisposable` | All `unavailable`. All 6 creation descriptors stay open; dispose works afterwards. |
| Write on a distinct handle from inside a write | Allowed; the other handle goes 0 → 2; the outer goes +2 only |
| Async callback (returns a Promise) | `unavailable`; generation +2; the code after `await` runs later, unguarded |
| Callback that schedules `setImmediate` | Returns normally; the deferred write lands after return; a later observation accepts it |
| After disposal | `stableGeneration`, write (callback not run), observe and `held()` all `unavailable` |

**Sampling window.** `observeInventory` reads the generation before the first pin open. It checks it again after closing every scan descriptor. The sample therefore spans enumeration, both reads, final enumeration and descriptor closure. Section 6 confirms this with real writes at `start` and `finalClose`.

**Results stay clean**
- Own keys are exactly `rows` and `identities`, with no generation field in either. `JSON.stringify` works, so no BigInt leaks.
- Rows and identities are identical across generations 0 and 4.
- The model returns `unchanged` for both, and the confirmation shape is `REVIEW-PQ18 <hex>`.
- The counter does not enter rows, identities, bundles or confirmations.

## 6. Task 2: timing on real ext4, direct and wrapped

There is no metadata masking; this is a real same-size `pwrite` to `store/metadata.json`. Each cell is 40 trials, and the three columns are three independent probe runs.

| Injection position | Direct accepted | Returned | Wrapped accepted |
|---|---|---|---|
| `start` (after the generation sample, before the first pin open) | 40 / 40 / 40 | new bytes | **0 / 0 / 0** |
| `beforeBoth` (before the reader's first target open) | 9 / 8 / 5 | new bytes | **0 / 0 / 0** |
| `betweenReads` (before the second target open) | 0 / 0 / 0 | — | 0 / 0 / 0 |
| `afterSecond` (after the second target close) | 12 / 9 / 12 | **stale** (pre-write bytes) | **0 / 0 / 0** |
| `finalClose` (after the last scan fd closes, before the generation re-check) | 40 / 40 / 40 | **stale** | **0 / 0 / 0** |

**Independent position checks**
- **/proc/self/fd at each injection.** Descriptors under the fixture root were 6 at `start` and `finalClose` (creation pins only) and 12 elsewhere (6 pins plus 6 scan directories). Descriptors on the target file were 0 every time. Reader target opens so far were 0, 1, 2, 2 and 2.
- **Byte comparisons outside the reader.** Each trial read the file before and after the write using unhooked `open` and `pread`. Every accepted direct trial returned exactly the post-write bytes (`start`, `beforeBoth`) or exactly the pre-write bytes (`afterSecond`, `finalClose`).
- **strace** (`claude24-strace-order.json`, one direct trial per position):
  - `start`: marker, write, open, read, open, read
  - `beforeBoth`: marker, write, open
  - `betweenReads`: open, read, marker, write, open
  - `afterSecond`: open, read, open, read, marker, write
  - `finalClose`: open, read, open, read, marker, write
  - Under strace, the slower timing made `beforeBoth`, `betweenReads` and `afterSecond` refuse through ctime.

**Real ext4 versus simulated.** The suite's `timingTrials` are deterministic equal-metadata tests (`metadata: 'simulated equal'`):
- `beforeBoth` and `afterSecond`: wrapped 40/40 refused, direct 40/40 accepted.
- They show the logic boundary. The real ext4 figures above show frequencies on this clock and say nothing about other platforms.
- Direct writes between the reads are refused by the byte comparison regardless of the clock (0/120 here).

**Writer in another process (outside the guarantee)**
- A child Node process flipped the target's last byte in a loop. It was visible via `ps` and confirmed gone after `SIGKILL`.
- 40 observations gave 15 / 10 / 10 accepted, of which 6 / 4 / 3 returned the child's bytes.
- The generation stayed 0, as documented: cooperation is in-process and per handle only.

**Missing root and revocation**
- A renamed-away root gives exactly `unavailable`, with no path in the message or stack.
- All 6 descriptors close; every pin's `held()`, the write wrapper and observe are `unavailable`; the moved tree is untouched. The probe removed it.
- A delete-first replacement root gives `unavailable`; descriptors close and the replacement is preserved.
- A root replaced by a symlink: `unavailable`, target unchanged.
- A forged handle and a second dispose: `unavailable`.
- **An injected `rmSync` failure gives `unavailable`; the handle is revoked and descriptors close, but the tree remains with no handle left to retry** (R24-2).
- The probe cleaned all 6 of its own replacement or moved trees, so leftovers before cleanup were 6 and after were 0.
- Totals: 412 disposals with `ok`, overall fd delta 0.

**Special bits on directories.** `store` at 2700 and at 1700 is accepted. The policy covers regular files only (directories check `0o077`), which matches the proposal text.

## 7. Findings

| ID | Severity | Finding |
|---|---|---|
| R24-1 | Confirmed, residual | Wrapped writes on the same handle are refused 120/120 at each of the five positions on real ext4. That includes after descriptor closure, which shows the generation check really runs after `close`. Direct writes still pass:<br>• before both reads: 5–9/40, returning new bytes<br>• after the second read: 9–12/40, stale<br>• at final close: 40/40, stale<br>The protocol covers only cooperative, synchronous, same-process writes on the same handle, as R23-1 states. |
| R24-2 | Low | When removal fails, disposal revokes the handle and closes descriptors but leaves the tree with no handle or path to retry. Suggest documenting that the caller must clean `handle.root` itself after an `unavailable` from disposal, or adding a test that does so. |
| R24-3 | Low | The wrapper contract is not enforced at three edges:<br>• A value- or Promise-returning callback is refused only after its side effects ran, and the async tail then runs unguarded.<br>• A deferred write lands after the wrapper returns and is accepted by later scans.<br>• By inspection (the counter is per handle), a callback on handle A that writes into handle B's tree does not invalidate B's scan.<br>All three are within the documented "outside the guarantee" wording. Suggest a short test for each, to pin the limit. |
| R24-4 | Info | On Linux ext4, all three special bits are real `chmod` results, not simulated. Mac setuid/setgid coverage is simulated through lstat. Directory special bits are accepted by design. |
| R24-5 | Info | The fixture write counter (`generation`, BigInt, disposable module) and the bundle hold token (`generation`, Number, bundle module) share a name. They are unrelated today, but a distinct name such as `writeEpoch` would avoid confusion once hold continuity is modelled. |
| R24-6 | Info | A writer in another process is unaffected by the protocol (accepted 10–15/40 on ext4), as documented. |

No finding affects the absence of runtime imports, the cleanliness of results or the gates.

## 8. Fixture-only lock options and lost or reacquired holds

**Constraint.** A lock file cannot live inside root, `source`, `authority` or `store`. The reader refuses any name outside the 13-slot layout, so the lock must sit outside the scanned tree (for example, a sibling of the disposable root) or the layout would have to change.

| Option | Cross-process | Crash release | Lost-hold signal | Cost |
|---|---|---|---|---|
| In-process per-handle token (today's generation) | No | n/a | Counter change | None |
| `O_CREAT\|O_EXCL` lock file plus retained descriptor and a 128-bit nonce in its contents | Cooperative processes see `EEXIST` | No: a stale file remains and needs explicit recovery | Path missing, `lstat` dev/ino/birthtime ≠ retained `fstat`, retained `fstat` `nlink===0` (unlinked while held), nonce changed | None; Linux and macOS |
| `mkdir`-based lock directory | Same | No | Same, using a directory | None |
| `flock(2)` through `flock(1)` in a child process | Yes, advisory | Yes, on holder exit | Holder pid gone (`ps`), pipe end-of-file | Linux only (stock macOS lacks `flock(1)`) |
| `fcntl` or `flock` through a native addon | Yes, advisory | Yes | Needs extra signalling. POSIX `fcntl` locks drop silently when *any* descriptor on the file closes in the process. | New dependency |

**Detecting lost or reacquired holds.** Record `{nonce, dev, ino, birthtimeNs}` from the retained descriptor at acquire. Re-check it before the first enumeration, after descriptor closure, at `decide` and at `release`.
- **Lost hold:** the path is absent, the identity differs, the retained `nlink` is 0, or the holder has exited.
- **Reacquired hold:** a new nonce or identity, even when every observed byte is equal.
- Because the retained descriptor pins the inode, an inode-reuse ABA cannot happen while it is held (0/50 pinned reuse in review 22).
- Any OS lock stays advisory: a non-cooperating writer still passes, and the tests should demonstrate that.
- The hold record must stay outside rows, identities and confirmations.

## 9. Smallest next disconnected step

Add a fixture-only `O_EXCL` lock-file holder in the disposable harness, with no OS lock and no new dependency:
- **Placement:** the lock is a sibling `<root>.lock`, mode 0600, holding a 128-bit nonce, with a retained descriptor. Disposal removes it together with the root.
- **Checks:** `observeInventory` compares the hold record before the first enumeration and after descriptor closure, alongside the generation.
- **Refusals to test:**
  - the lock unlinked while held (`nlink 0`)
  - the lock replaced by a new inode
  - the lock reacquired with a new nonce and identical bytes
  - a second cooperative acquirer getting `EEXIST`
- **Limits to demonstrate:** a non-cooperating direct writer still passes, and a crashed holder leaves a visible stale lock that is never removed automatically.
- **Separation:** the record stays out of rows, identities, bundles and confirmations.

Fold in the R24-2 and R24-3 limit tests, and consider renaming the counter (R24-5).

## 10. Gates left open

F1, F2, F02-06, rollback, recovery interruptions, provider trust, inner signatures, execution, separate custody and physical durability stay open, as do all adoption gates. Nothing here touches live wallets, real locks, recovery, migration, signing, broadcast or export.

## Files in this directory

| File | Purpose |
|---|---|
| `REVIEW.md` | This review |
| `pq18-reviewed.sha256` | 133-entry manifest at 2789592 |
| `reproduced-counts.txt` | Per-suite counts |
| `claude24-probe.cjs` | Probe (sha256 `c2396767…7882`), modes `full` and `strace` |
| `claude24-probe-run1-results.json`, `-run2-`, `-run3-` | Three full probe runs |
| `claude24-strace-order.json` | Syscall-order evidence for the five injection positions |
| `claude24-inventory-tests-linux.json` | Results JSON the inventory suite wrote in the disposable test copy |
