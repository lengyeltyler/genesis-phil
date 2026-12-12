# Claude review 22 — disposable inventory reader and hold nonces

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-12 UTC.
- **Remote HEAD** (`research/pq18-recovery-progress`, confirmed with `git ls-remote`): `24d4468ca0ac5cec7622ce372634522b264e2a03`, parent `b7de40983be568db2b9fb6ddedfbd7e48a947ff0`. Reviewed from a fresh disposable clone.
- **Local HEAD** of the stale Mac checkout: `68533dbf2efd3bf673f5295b2baa211dcf9a4a18`. Untouched apart from this new untracked directory beside reviews 14–21.
- **Test copy:** a disposable copy with the v3 files overlaid. All 169 tracked runnable `.cjs` files match `24d4468` by sha256 (aggregate `fd4df20c…7fdd`).

Scope: review only. Throwaway `mkdtemp` fixtures only. No live paths, credentials, real locks, recovery, signing, broadcast, migration or export. **Not a production certification. Adoption, execution and physical gates remain open.**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (114 entries from `24d4468`; file sha256 `57547241…05b3`).
- **[RAN]**: executed by Claude.
- **[CODEX]**: reported by Codex and not reproduced.

## 0. Integrity and delta
- [RAN] From `pq-18`: `results/current-revision-review.sha256` **90/90** match. From `research`: `results/source-sha256.json` **48/48** match. **30 baseline pins:** 30/30 unchanged.
- [RAN] `../pq-review-claude-21/pq18-reviewed.sha256` against `24d4468`: **97 match, 10 changed**:
  - docs and manifests: ROADMAP-STATUS, ROADMAP, CLAUDE-NEXT-REVIEW, JOURNAL-V3-PROPOSAL, README, results current-revision-review/source-sha256/journal-v3-bundle-tests
  - code: `journal-v3-bundle.cjs`, `journal-v3-bundle-tests.cjs`

  New: `journal-v3-layout.cjs`, `-disposable.cjs`, `-inventory.cjs`, `-inventory-tests.cjs`, `-bundle-fixtures.cjs`, `results/journal-v3-inventory-tests.json` and `REVIEW21-RESPONSE.md`. The stage, codec and envelope modules are unchanged.
- [RAN] **All nine review-21 files** are byte-identical in the commit and on the Mac.
- [CODE] **No runtime imports:**
  - `journal-v3-inventory.cjs` imports only layout and disposable; it never imports the bundle model.
  - The bundle imports layout but not the reader.
  - Only `journal-v3-inventory-tests.cjs` imports both.
  - Nothing in the PQ-16/17 or other PQ-18 runtime modules imports any v3 module.

## 1. Reproduction ([RAN], **non-root Linux** aarch64, uid 1001, kernel 6.8.0, ext4 temp directory, Node v22.23.5, `/usr/bin/mkfifo` and `/bin/ps` available)

| Suite | Recorded | Claude rerun | Class |
|---|---|---|---|
| journal-v3-inventory-tests | 43, 0 skips (Codex Mac) | **43 pass, 0 skips** (chmod 000 ran: non-root) | Real temporary files, harness-made changes |
| journal-v3-bundle-tests | 44 (Mac) | **44 pass** | Simulated bundle v2 |
| journal-v3-stage-tests | 90 (Mac) | **90 pass** | |
| journal-v3-codec-tests | 36 (Mac) | **36 pass** | |
| exact-bytes-tests | 26 (Mac) | **26 pass** | |
| tests (observation/model) | 66 (Mac) | **66 pass** | |
| snapshot-classifier, evidence, store-identity | 26/33/13 (prior) | **pass** | Actual scanner |
| sealed-crash-tests | 4 (prior) | **4 pass** | Real child exits |
| assembler, sealed-journal | 32/36 (prior) | **pass** | Actual acquisition; no ready plan |
| assembler-flow-tests | 14 (prior) | **14 pass** | **Synthetic ready flow (fabricated clear pool), not real acquisition** |
| inclusion, authority, plan, plan-crash | 32/13/54/27 (prior) | **pass** | |

**Actual reruns: all 589 checks across 17 suites pass on `24d4468`, every suite exit 0, no skips on this platform.** The inventory and bundle suites ran from the repository root with PQ-01 and PQ-07 dependencies. Codex's 305 fresh Mac checks and 284 prior results are shown separately above. My earlier 543 were on the parent only. The test runs left no `phil-inventory-*` directories behind.

## 2. ReviewBundle.v2 and holds [CODE, RAN]
- **Digest:** `claude22-bundle-digest.py` independently rebuilds canonical JSON (UTF-16 order) and reproduces `bundleDigest` with the nonce included. Removing the nonce or substituting another value breaks the match. All 13 inventory entries match their bytes. The nonce is 32 lowercase hex characters, freshly sampled per acquire, and reused only for the same hold's recheck.
- **Confirmation separation:**

  | Case | Result |
  |---|---|
  | reacquire on the same source | new nonce; old confirmation → `stale:confirmation` |
  | two cloned sources held concurrently | distinct confirmations; cross use → `stale:confirmation` |
  | two fresh module instances on the **same object**, both generation 1 | **both acquire concurrently**, confirmations differ, cross use is rejected, each decides its own |

- **Confirmation separation is not exclusion.** The nonce prevents confirmation replay across holds, but concurrent holds over the same source are still possible across module instances and clones (documented).
- **Release on capture failure:**
  - A known refusal (`file_type`) or an unexpected error (a detached ArrayBuffer → `unavailable`) releases the hold; the next acquire decides normally.
  - A detached buffer at decision → `stale:unavailable`, and the hold is released.
- **Buffer length overrides:** own `length` and `byteLength` accessors that over- or under-report are ignored. Size and digest come from the intrinsic typed-array length and match the real bytes. A plain object with `Buffer.prototype` → `unavailable`.
- **Probe note:** my first probe run detached a pooled Buffer, which broke Node's shared buffer pool. The final probe detaches only a dedicated `Buffer.alloc` buffer.

## 3. Disposable reader [CODE, RAN]
### Contract checks
- **Issued-handle boundary:** a forged `{root}` copy, a handle from a fresh disposable-module instance, and the original handle passed to a freshly loaded reader (which binds to a new disposable instance) all → `unavailable`. Operations `"01"`, `"0"`, `"10001"`, `"1.0"`, `" 1"`, the number `1` and the valid-but-absent `"2"` → `unavailable`.
- **Clean read:**
  - 13 sorted rows `{name,type,value}` plus 13 separate identities `{name,dev,ino}`, with `null`/`null` for the absent temp.
  - Identities match `lstat`; containers are frozen; each Buffer is independent.
  - Bytes equal the fixture, and a second read is equal.
  - **Rows fed to `createModel` → `unchanged:roll_forward_eligible`. Rows merged with identities → `inventory`**, so identities cannot enter the model.
- **Adapter reads versus harness writes:**
  - A probe-local trap on 20 mutating `fs` calls recorded **none** while the adapter ran (clean and every refusal).
  - All 36 opens used `O_RDONLY|O_NOFOLLOW|O_NONBLOCK` with no write, create, truncate or append flags.
  - Every mutation in these vectors was made by the harness or probe before or during a read, never by the reader.
  - The reader performs **0** scrypt derivations.
- **Independent tree comparison** (GNU `find` with type, path, inode, link count, size, mode, uid, mtime and ctime, plus `sha256sum`, recorded after the harness mutation and before/after the reader): unchanged on the clean read and on all 26 refusal or boundary vectors below. Access time is excluded, as in the contract.

### Refusals (all `unavailable`, tree unchanged)
- an extra file in each of the six namespaces (including root), an extra directory, a second operation's registry, a dotfile
- a symlink file, a dangling symlink in an optional slot, a FIFO in an optional or required slot, a directory in an optional slot
- a hard link to an allowed file (`nlink` 2, including both names inside the allowlist)
- a missing required file
- `chmod 000` on the optional temp and on a required file (non-root: real `EACCES`)
- group-readable `store/`, group-searchable root, a non-executable `authority/`
- a 4,097-byte marker
- a symlink in a namespace path
- mid-read changes: an append, a rename-swap to a new inode, a same-size last-byte change after a stable period, a new extra file, an optional file appearing

**Accepted:** an empty temp (a regular 0-byte row, distinct from `ENOENT`), a marker of exactly 4,096 bytes, all three optional slots absent, and a world-writable file mode (0666; R22-3).

### Residual path and time races (probe and supplement)
1. **Coarse timestamps on Linux ext4.** 197/200 consecutive same-size rewrites left `(ino, size, mtimeNs, ctimeNs)` identical, because ctime advances in roughly 1 ms ticks. In a targeted test, a same-size rewrite made just before enumeration's `lstat`, followed by another made just before the read, was **accepted in 54/60 trials**. The returned bytes were the second write's, not the enumeration-time state, with every metadata comparison equal (R22-1).
2. **Immediate inode reuse on ext4.** A deleted directory's or file's inode number was reused by the next create **50/50** times (`claude22-inode-reuse-results.json`). Deleting `authority/` and recreating it with identical contents after pinning was **accepted** (`recreatedNamespace: returned rows`), because the pin is only `(dev, ino)`. Codex's test renames the old directory aside first, which keeps the old inode alive, so it is refused (R22-2).
3. **Path resolution is not atomic.** Opens are path-based (Node has no `openat`). Ancestors above the pinned root (the temp directory chain) are not verified. Directory checks around each open plus file identity catch swaps except where (1) or (2) applies. This matches the contract's stated assumption of private fixtures without hostile writers.

### Cleanup
`createDisposable` has no dispose function; removal is the caller's job. The Codex suites left nothing behind. My probe leaked one unpopulated directory, created via a second disposable-module instance, and fixtures with restrictive permissions need `chmod -R u+rwX` before removal. Both were cleaned up by hand.

## 4. Platform differences
- **Linux, non-root (this run):** the `chmod 000` vector ran rather than being skipped; under root it would be skipped (as the suite does), because root bypasses permission bits. `mkfifo`, `/bin/ps` and the crash suite all work here.
- **Timestamps:** ext4 here shows about 1 ms ctime granularity. macOS APFS (Codex's platform) records nanosecond timestamps, so the same-tick window there should be much narrower. I did not reproduce APFS behaviour.
- **Inode reuse:** ext4 reuses freed inode numbers immediately. APFS assigns object IDs differently (not measured here), which may explain why the Mac and Linux results agree on Codex's rename-first vector but my delete-first vector exposes the gap only on ext4.

## 5. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R22-1 | Low — boundary for adapter use | `readFile` / `enumerate` `same()` | Change detection relies on metadata equality, which is blind to same-size in-place rewrites within one timestamp tick on Linux ext4 (54/60 accepted). The contract does say it cannot guarantee a point in time and assumes no hostile writers, but this mechanism and its platform dependence are not documented. | Document coarse-timestamp behaviour per filesystem. Before adoption, rely on real lock exclusion of writers. Optionally treat `ctime` within ~2 ticks of observation start as `unavailable` (a quiescence window), or read twice through fresh descriptors and compare bytes. |
| R22-2 | Low | `journal-v3-disposable.cjs` pins | A `(dev, ino)` pin is not a durable identity: ext4 reuses inode numbers immediately, so a namespace deleted and recreated after pinning passes the pin. | Keep each pinned directory open by descriptor from creation until observation (an open inode cannot be recycled) and compare `fstat(fd)` with `lstat(path)`. Additionally pin `birthtimeNs` where available (statx btime on Linux ext4, APFS). Add a delete-then-recreate vector. |
| R22-3 | Info | `enumerate` | File mode is not checked: 0666 files are accepted. That is harmless while every parent is 0700 and owned, but a real adapter should state it. | Require `(mode & 0o077) === 0` for files, or document why parent privacy suffices. |
| R22-4 | Info | bundle holds | Confirmation separation is now strong, but exclusion is still per object and per module (documented). | Unchanged: real locks are required. |
| R22-5 | Info | harness | There is no dispose API, and restrictive-permission fixtures need a permission reset before removal. | Add `disposeDisposable(handle)` (restore u+rwX, then remove), with tests asserting no leftovers. |
| R22-6 | Info — cost | | The reader adds no derivations; the bundle cost is unchanged (6–14 per session). | |

**No correctness or safety bug in the stated threat model (private fixtures, no hostile writers).** R22-1 and R22-2 show where the reader's change and identity checks are weaker than their wording suggests on Linux. The R21 items are resolved as described: the nonce for R21-1, intrinsic length for R21-2, normalized `unavailable` for R21-3; R21-4 and R21-5 are documented.

## 6. Smallest next disconnected step
**Harden reader identity and time evidence in the disposable harness, still without real locks or live paths.**
1. The harness keeps an `O_DIRECTORY` descriptor per pinned directory from creation through observation, and the reader verifies `fstat(pinFd)` equals `lstat(path)` and the scan descriptor. Add `birthtimeNs` to pins where non-zero.
2. Add a quiescence rule: a file whose ctime falls within a configurable window (≥ 2 ms on ext4) before the scan start → `unavailable`, or a second full read compared byte for byte.
3. Add vectors:
   - delete-and-recreate of each namespace with identical contents (refused)
   - a same-tick same-size rewrite between enumeration and read (refused, or explicitly marked unsupported)
   - a mode-0666 file decision
   - `disposeDisposable` leaving nothing behind, including after `chmod 000`
4. Record per-platform timestamp granularity and inode-reuse measurements in the results JSON, so Mac and Linux runs are comparable.

After that, the remaining step before any non-disposable inventory is a lock-continuity model: a fixture-held advisory lock whose owner bytes and hold token are bound into the bundle. That remains separate from adoption.

Files: `REVIEW.md`, `pq18-reviewed.sha256`, `reproduced-counts.txt`, `claude22-probe.cjs`, `claude22-probe-results.json`, `claude22-bundle-digest.py`, `independent-bundle-digest.txt`, `claude22-inode-reuse.cjs`, `claude22-inode-reuse-results.json`.
