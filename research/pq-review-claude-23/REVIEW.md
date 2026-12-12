# Claude review 23: disposable directory identity and repeated reads

Review only. I did not modify any reviewed code. Every fixture was a throwaway directory created by `createDisposable` and removed by `disposeDisposable` in `finally`. There were no live wallets, real locks, recovery, migration, signing, broadcast, execution or export. This is not a production certification.

## 1. Revisions

| Item | Value |
|---|---|
| Remote `research/pq18-recovery-progress` (`git ls-remote`) | `2cfa88fa5859f651dc2259cac2ab4ea86bab5b2a` |
| Fresh disposable clone HEAD | `2cfa88fa5859f651dc2259cac2ab4ea86bab5b2a` (parent `24d4468ca0ac5cec7622ce372634522b264e2a03`) |
| Old Mac checkout | `68533dbf2efd3bf673f5295b2baa211dcf9a4a18` (stale; used only to hold untracked review directories) |
| Test copy | Local research tree overlaid with all 169 tracked `.cjs` files from 2cfa88f; aggregate sha256 `e1c750f2…67a4` matched the clone |

## 2. Integrity

| Check | Result |
|---|---|
| `pq-18/results/current-revision-review.sha256` | 91/91 OK |
| `research/results/source-sha256.json` (run from `research/`) | 48/48 OK |
| 30 baseline pins | 30/30 OK |
| `../pq-review-claude-22/pq18-reviewed.sha256` against 2cfa88f | 103 OK, 11 changed, 0 missing |
| Committed review-22 files against the Mac originals | 9/9 identical |
| Review-22 files on the Mac against this review's manifest | 9/9 OK (originals preserved) |
| New manifest `pq18-reviewed.sha256` | 124 entries, sha256 `ed91eb77f803e520e6a7031bcb015c4eda181fd20d077ec622ec1a28f5603d3f` |

The 11 entries that changed from 24d4468 to 2cfa88f:
- docs: `../ROADMAP-STATUS.md`, `../ROADMAP.md`, `CLAUDE-NEXT-REVIEW.md`, `JOURNAL-V3-PROPOSAL.md`, `README.md`
- code: `journal-v3-disposable.cjs`, `journal-v3-inventory.cjs`, `journal-v3-inventory-tests.cjs`
- results: `results/current-revision-review.sha256`, `results/journal-v3-inventory-tests.json`, `results/source-sha256.json`

The new manifest is the review-22 list plus `REVIEW22-RESPONSE.md` and the nine committed review-22 files.

**Runtime imports.**
- v3 modules are imported only by other v3 modules, their tests and Claude probes.
- `journal-v3-disposable.cjs` is imported only by `journal-v3-inventory.cjs` and the inventory tests.
- The bundle model does not import the reader.
- No wallet, desktop, web or recovery runtime path imports any of these modules.

Sources read: `REVIEW22-RESPONSE.md` (R22-1 to R22-6), `JOURNAL-V3-PROPOSAL.md` § "Review 22 — stronger disposable observations", and the full current `journal-v3-disposable.cjs`, `journal-v3-inventory.cjs` and `journal-v3-inventory-tests.cjs`.

## 3. Reproduction (counts only)

Platform: Linux aarch64, non-root uid 1001, kernel 6.8.0-149, ext4 temporary directory, Node v22.23.5. `mkfifo`, `ps` and `/proc/self/fd` were available. Every suite ran from the repository root with the PQ-01 and PQ-07 `node_modules` linked read-only.

| Suite | Mac claim | Claude (Linux) |
|---|---|---|
| journal-v3-inventory | 57 | **57** |
| journal-v3-bundle | 44 | **44** |
| journal-v3-stage | 90 | **90** |
| journal-v3-codec | 36 | **36** |
| exact-bytes | 26 | **26** |
| tests.cjs (model) | 66 | **66** |
| *Fresh-on-Mac subtotal* | *319* | ***319*** |
| snapshot-classifier / evidence / store-identity / sealed-crash | prior | 26 / 33 / 13 / 4 |
| assembler / sealed-journal / authority / inclusion | prior | 32 / 36 / 13 / 32 |
| plan / plan-crash | prior | 54 / 27 |
| assembler-flow (synthetic ready flow, fabricated clear pool) | prior | 14 |
| *Prior subtotal* | *284* | ***284*** |
| **Total** | **603** | **603**; 589 excluding the synthetic flow |

- 0 failures. All 17 suites exited 0.
- Skips: none. The inventory results JSON reports `skipped: []`. The only "skip" match in the plan suite is the test name "transition validator refuses skipped generation".
- No `phil-inventory-*` leftovers were found before or after the runs.

The assembler-flow suite is a synthetic ready flow. It is not evidence of a real recovery path.

## 4. Platform measurements (kept separate from counts)

| Measurement | Mac (response) | Claude ext4, suite `measure()` | Claude ext4, probe |
|---|---|---|---|
| Same-size rewrites with ctime and mtime both unchanged | 0/200 | **189/200** | **187/200** |
| Minimum positive ctime step | 35,625 ns | **1,000,000 ns** | 1,000,000 ns |
| Unpinned inode reuse (files / dirs) | 0/50 | **50/50 / 50/50** | 50/50 / 50/50 |
| Inode reuse while a descriptor is held | n/a | n/a | **0/50** |

The nanosecond fields on this ext4 mount advance in 1 ms ticks. That makes same-tick rewrites the common case here rather than an edge case.

## 5. Task 1: disposable creation, descriptors, disposal

Results come from probe v2, sections A–D (`claude23-probe-v2-results.json`). Probe v1 gives the same values for A–D.

**Creation descriptors**
- `createDisposable` adds exactly 6 descriptors. Through `/proc/self/fd` they point to `.`, `authority`, `source`, `source/pq18-journal-registry`, `source/pq18-journal-snapshots` and `store`.
- The descriptors stay open across observations and close on disposal (fd delta 0).
- Scan descriptors are distinct from creation descriptors.

**Birth time**
- `birthtimeNs` is nonzero and matches `statx`.
- At ms granularity, the six directories share one or two birth ticks.

**Descriptor closure on failure.** The fd delta is 0 after each of:
- a clean read
- a refused read
- an injected `readSync` error mid-scan
- an injected `createDisposable` failure on the 4th directory open (0 directories left behind)

Across 176 disposals in the probe, the overall fd delta is 0.

**After disposal**
- `held()` on captured pins throws `unavailable`.
- `observeInventory` and a second `disposeDisposable` both throw `unavailable`.
- `pinsFor` returns `undefined`, which `scan` turns into a refusal.

**Delete-first recreation**
- Copying out, deleting and recreating each of the five namespaces is refused every time.
- The recreated inode never matched the held one, so the held descriptor is what stops reuse (0/50 pinned against 50/50 unpinned).
- Birth time differed in 1/5 namespaces in run v1 and 5/5 in run v2, so birth time is supplementary evidence on ext4.

**File modes**

| Mode | Result |
|---|---|
| 0400, 0600, 0700 | accepted |
| 0640, 0604, 0610, 0602, 0666 | refused |
| 0000 | refused (cannot be opened) |
| **4600 (setuid)** | **accepted** (R23-3) |

**Restrictive disposal.** A root at 000 with nested 000 directories and a 000 file is removed completely.

**Symlink and hardlink to an outside directory.** Disposal removed only the links:
- The outside tree's content, inode and mode are unchanged.
- The hardlinked file's link count is back to 1.
- Its ctime necessarily changed.

**Replacement root (delete-first)**
- The read is refused and dispose is refused.
- The replacement is preserved and the handle stays revoked.
- The probe removed its own replacement afterwards.

**Root replaced by a symlink.** Dispose is refused and the target is unchanged.

**Root renamed away.** Dispose throws a **raw `ENOENT` containing the absolute path** instead of `unavailable` (R23-2). The descriptors still close (−6) and the moved tree is untouched.

**Forged handle.** Refused.

**No reader writes**
- The trap on mutating `fs` calls recorded 0 calls.
- There were 30 opens: 6 directory opens plus 24 file opens (12 regular rows × 2 reads). Every one was read-only with `O_NOFOLLOW|O_NONBLOCK`.
- The `find`/`sha256sum` tree comparison is unchanged.

**Cleanup**
- The probe created 4 replacement or moved trees. All were removed by the probe; there are 0 `claude23-*` or `phil-inventory-*` leftovers.
- The VM test copy was deleted after the run.

## 6. Task 2: bounded double read and timing on real ext4

There are no metadata masks here: these are real rewrites of `store/metadata.json`. Each case is one injection per trial, 40 trials.

| When the rewrite lands | Accepted | Returned bytes |
|---|---|---|
| After the first enumeration, **before both reads** | **27/40** | the new bytes, which differ from what enumeration saw |
| **Between read 1 and read 2** | **0/40** | — |
| Changed then restored to the *original* before read 2 (which differs from read 1) | 0/40 | — |
| **After read 2**, at the final enumeration | **24/40** | **stale**: differs from the file on disk afterwards |

- The second bounded read with exact `Buffer.equals` refuses every change that lands between the two reads, independent of timestamps.
- A rewrite completed before both reads is indistinguishable to the reader whenever it falls in the same 1 ms ctime tick (27/40). The double read cannot tell this apart from the file having always held those bytes.
- A change after the last read is caught only when the final enumeration sees a timestamp step (16/40 here). Otherwise the result is stale.
- A true ABA, where the file is restored to the *read-1* bytes before read 2, is unobservable by construction. It is equivalent to a stable file during the reads. I did not test it separately.

**Deterministic identical-metadata tests.** `simulated identical timestamps, same size betweenPasses` (throws) and `beforeBoth` (accepted with the new bytes) both passed. They describe the same boundary as the real ext4 data.

**Residual path and time limits**
1. There is no writer exclusion. Same-tick rewrites before both reads and changes after the last read pass.
2. Ancestry is resolved by path joins re-verified against the held descriptors, not by `openat` from those descriptors. Each step is re-checked, but path and descriptor are not resolved atomically.
3. Scan descriptors are short-lived. Only the six creation descriptors are long-lived.
4. Observations are mixed-time: rows from different files are read at different moments.
5. Everything here assumes controlled fixtures with no concurrent writers outside the harness.

**Rows and identities stay separate**
- Row keys are `{name,type,value}` and identity keys are `{name,dev,ino}`.
- The model accepts the rows unchanged.
- Rows merged with identities are refused (`inventory`).
- No identity or lock evidence enters the simulated confirmation.

## 7. Findings

| ID | Severity | Finding |
|---|---|---|
| R23-1 | Residual (documented) | On ext4 with a 1 ms tick, a rewrite before both reads is accepted 27/40 and a change after the second read returns stale bytes 24/40. Changes between reads are refused 40/40. This confirms R22-1 as stated; only writer exclusion closes it. |
| R23-2 | Low | `disposeDisposable` on a missing root throws a raw `ENOENT` that includes the absolute temporary path, not `unavailable`. Descriptors close and the handle is revoked, so only the error vocabulary and path disclosure are affected. Suggest mapping it to `unavailable` and adding a renamed-away-root test. |
| R23-3 | Low | Only `0o077` is checked. Setuid, setgid and sticky bits on regular files are accepted (4600). This is harmless for fixtures, but `(mode & 0o7077)===0n` or a documented exclusion would make the policy explicit. |
| R23-4 | Info | On ext4 at creation, birth time adds little: siblings share ms ticks and recreation birth differences ranged from 1/5 to 5/5 between runs. Every refusal came from the held inode. Describe birthtime as supplementary. |
| R23-5 | Info | The Mac and ext4 clocks differ by orders of magnitude (0/200 against 187–189/200 unchanged). The double read is what makes the result clock-independent, so keep both platform figures in the docs. |
| R23-6 | Process | Probe v1, section E, contained a harness artifact. Its `flip`/`restore` helpers used the hooked `fs.openSync`, so every injection fired one open early. Its "betweenReads" 32/40 figure actually measured before-both reads. Probe v2 uses the unhooked open and records which reader open each injection hit. v1 and its results are preserved; v2 supersedes v1 for section E only. |

No finding affects the absence of runtime imports, the separation of rows and identities, or the gates.

## 8. Prerequisites for modelling fixture-held lock continuity

1. **A primitive must be chosen.** Node's `fs` has no `flock`/`fcntl` locking. The options are:
   - a child-process `flock(1)`, which exists on Linux but not stock macOS
   - an `O_EXCL` lock file, which has no continuity and leaves stale locks
   - a native addon, which is a new dependency

   This decision comes before any code.
2. **Writer protocol.** Any OS lock is advisory, so continuity holds only against cooperative fixture writers. Tests must include a non-cooperative writer that is shown to pass, to document the limit.
3. **Holder identity.** A lock token (nonce plus held-descriptor dev, ino and birthtime) must be recorded before the first enumeration and re-checked after the final enumeration, at `decide` and at `release`. It must be kept apart from rows, identities and the simulated confirmation.
4. **Loss semantics.** A dropped and re-acquired lock between acquire and decide must refuse, even if the bytes are equal. So must process exit or descriptor close, and disposal while the lock is held.
5. **Platform matrix.** Run on Linux non-root (ext4, 1 ms ticks) and on macOS (APFS), with measurements kept separate from counts as here.

## 9. Smallest next disconnected step

Add an **in-process cooperative-writer generation** to the disposable harness:
- The harness exposes a test-only write wrapper that increments a counter held per handle.
- `observeInventory` records the counter before the first enumeration and refuses if it changed by the final enumeration.
- The probe's before-both and after-second-read vectors, routed through the wrapper, must then refuse 40/40. A direct write that bypasses the wrapper must still pass, demonstrating the advisory limit.
- The counter is kept out of rows, identities and the confirmation.

This needs no OS lock, no new dependency and no live path.

Fold R23-2 (`unavailable` on a missing root) and R23-3 (special-mode policy) into the same change. Choosing a real lock primitive (§8.1) remains a separate decision.

## 10. Gates left open

F1, F2 and F02-06 stay open, as do all adoption gates, real adoption, execution and the physical gates. Nothing here touches live wallets, real locks, recovery, migration, signing, broadcast or export.

## Files in this directory

| File | Purpose |
|---|---|
| `REVIEW.md` | This review |
| `pq18-reviewed.sha256` | 124-entry manifest at 2cfa88f |
| `reproduced-counts.txt` | Per-suite counts |
| `claude23-probe.cjs`, `claude23-probe-v1-results.json` | Original probe and output, preserved; section E superseded (R23-6) |
| `claude23-probe-v2.cjs`, `claude23-probe-v2-results.json` | Corrected probe (sha256 `7fa489df…fa60f`) and output |
| `claude23-inventory-tests-linux.json` | Results JSON the inventory suite wrote in the disposable test copy (Linux measurements) |
