# Claude review 21 — simulated recovery evidence bundle (`journal-v3-bundle.cjs`)

Reviewer: Claude (independent of the Codex implementation). Date: 2026-12-12 UTC.
- **Remote HEAD** (`research/pq18-recovery-progress`, confirmed with `git ls-remote`): `b7de40983be568db2b9fb6ddedfbd7e48a947ff0`, parent `41cea9f2e02d7d4759bea1b25bd6d40839ef2278`. Reviewed from a fresh disposable clone.
- **Local HEAD** of the stale Mac checkout: `68533dbf2efd3bf673f5295b2baa211dcf9a4a18`. Untouched apart from this new untracked directory beside reviews 14–20.
- **Test copy:** a disposable Linux copy of the local research tree with the v3 files overlaid. All 164 tracked runnable `.cjs` files match `b7de409` by sha256. The only extra local file, the untracked `pq-review-claude/tools/compile_local.cjs`, is not part of the repository.

Scope: review only. All original sources, probes and results preserved. No real wallet, credentials, migration, signing service, broadcast, disk installation or export writer. Metadata, owners, paths and generations are synthetic fixtures. **Not a production certification. Adoption, execution and physical gates remain open.**

Evidence classes:
- **[CODE]**: read by Claude at the hashes in `pq18-reviewed.sha256` (107 entries from `b7de409`; file sha256 `9524778f…a047`).
- **[RAN]**: executed by Claude.
- **[CODEX]**: reported by Codex and not reproduced.

## 0. Integrity and delta
- [RAN] From `pq-18`: `results/current-revision-review.sha256` **83/83** match. From `research`: `results/source-sha256.json` **43/43** match.
- [RAN] **30 baseline pins** (`pq-16/*.cjs`, `pq-17/*.cjs`) are unchanged (30/30 against the list from review 20).
- [RAN] `../pq-review-claude-20/pq18-reviewed.sha256` against `b7de409`: **96 match, 7 changed**, all documentation and result manifests: ../ROADMAP-STATUS.md, ../ROADMAP.md, CLAUDE-NEXT-REVIEW.md, JOURNAL-V3-PROPOSAL.md, README.md, results/current-revision-review.sha256 and results/source-sha256.json. New: journal-v3-bundle.cjs, journal-v3-bundle-tests.cjs, results/journal-v3-bundle-tests.json and REVIEW20-RESPONSE.md.
- [RAN] **The earlier v3 code and callback session are unchanged:** `journal-v3-envelope.cjs`, `-codec.cjs`, `-stage.cjs` (which holds `openReviewSession`) and their tests are byte-identical to `41cea9f`.
- [RAN] My seven review-20 files are byte-identical to my originals on the Mac and in the commit.
- [CODE] **No runtime import:** v3 code is imported only by v3 modules, their tests and earlier Claude probes. Nothing in the PQ-16/17 runtime or the other PQ-18 runtime modules requires the bundle.

## 1. Reproduction ([RAN], Linux aarch64, Node v22.23.5, `/bin/ps` working)

| Suite | Recorded | Claude rerun | Class |
|---|---|---|---|
| journal-v3-bundle-tests | 41 (Codex Mac) | **41 pass** | Simulated single-operation bundle, holds and confirmation |
| journal-v3-stage-tests | 90 (Mac) | **90 pass** | In-memory stage, evidence, context digest, callback session |
| journal-v3-codec-tests | 36 (Mac) | **36 pass** | Codec |
| exact-bytes-tests | 26 (Mac) | **26 pass** | Pure helper |
| tests (observation/model) | 66 (Mac) | **66 pass** | Actual collector/model |
| snapshot-classifier, evidence, store-identity | 26/33/13 (prior) | **pass** | Actual scanner |
| sealed-crash-tests | 4 (prior) | **4 pass** | Real child exits |
| assembler-tests | 32 (prior) | **32 pass** | Actual acquisition; pending unknown, so no ready plan |
| sealed-journal-tests | 36 (prior) | **36 pass** | Actual collector/scanner/assembler |
| assembler-flow-tests | 14 (prior) | **14 pass** | **Synthetic ready flow: stand-ins with a fabricated clear pool, not actual acquisition** |
| inclusion, authority, plan, plan-crash | 32/13/54/27 (prior) | **pass** | As before |

**Actual reruns: all 543 checks across 16 suites pass on `b7de409`** (every suite exit 0; `reproduced-counts.txt`). The bundle suite ran from the repository root as `node research/pq-18/journal-v3-bundle-tests.cjs`, with the PQ-01 and PQ-07 dependencies linked read-only. Codex's 259 fresh Mac checks and 284 prior results are shown separately above. My earlier 502 were on `41cea9f` only.

## 2. Verified facts
### Digest [RAN]
`claude21-bundle-digest.py` independently rebuilds canonical JSON in Python (UTF-16 key order, compact, raw UTF-8) over the dumped bundle:
- It reproduces `bundleDigest = de9621a2…1ce6`.
- Each of the 13 inventory entries' size and SHA-256 matches the dumped bytes (12 regular entries; the absent temp has size 0 and a null digest with no file).
- The entries are unique and UTF-16-sorted.
- The review holds only `{bundle, bundleDigest}`. The bundle holds `{schema, generation, inventory, evidence, classification}`, with no password or file contents. Confirmation is exactly `REVIEW-PQ18 <digest>`.

### Thirteen exact slots, bounds and types [CODE, RAN]
- **Slots:** exactly the 13 documented names, each once. These all refuse with `inventory`:
  - an extra row, a missing row or a duplicate name
  - the registry for a second operation
  - a `..` path or a case variant
  - a row with an extra field (a supplied digest), an accessor `value` or a null-prototype row
- **Bounds** (every slot):

  | Size | Result |
  |---|---|
  | limit + 1 | `unavailable` |
  | exactly the limit | passes the bound and fails later checks for content reasons (`metadata_encoding`, `invalid_stage`) or opens (padded record/temp/snapshot) |

  Limits: 4,096 for the five small files and four owners; 524,288 for source metadata and the three record images; 2,796,479 for the stage.
- **Types:** `symlink`, `directory`, `fifo` or a forged `absent` type → `file_type`. A string or `Uint8Array` value → `unavailable`.
- **ENOENT versus unavailable:** `ENOENT` means confirmed absence only for current, temp and exported snapshot (type `absent`, size 0, null digest). `ENOENT` on any required slot, and `EACCES`, `EIO` or `null` on any slot, give `unavailable`. An empty regular temp keeps its own digest (`e3b0c442…`) and diagnoses as `inconsistent` → `foreign_preserve`, distinct from absence.

### Strict JSON before context and authenticated data [CODE, RAN]
- **Scope:** `Date`, `undefined`, `-0`, `NaN`, `BigInt`, sparse arrays, arrays with extra properties, getters, non-enumerable or symbol keys, null prototypes, proxies, cycles, lone surrogates (in values and keys), depth > 64 and an oversized string all refuse with `scope`. An extra or missing context key refuses with `context`. **Every one of these refusals ran zero scrypt derivations**, so they happen before fingerprinting or authenticated decryption. Shared (acyclic) references are accepted, which is harmless.
- **Metadata bytes:**
  - Accepted: exactly compact JSON plus at most one final `\n`.
  - Refused as `metadata_encoding`: extra spaces, two newlines, CRLF, a BOM, escaped characters, duplicate keys or invalid UTF-8.
  - Refused by identity checks: a `"__proto__"` key (`store`).
  - Key reordering is accepted, because the comparison is semantic; the exact bytes are still bound by the inventory digest.

### Identity, owners, generation and confirmation [CODE, RAN]
- **Identity refusals:** source session ID mismatch → `source`; authority marker directory or authority store ID → `authority`; registration store ID or directory → `registration`; store metadata operation → `store`. Equal, nested or `..` roots → `roots`. Operation IDs `0` and `10001` → `context`.
- **Owners:** a differing PID, a duplicate instance, swapped lock names, another purpose, an extra field or an uppercase instance → `owner`. A differing `createdAt` is accepted, but owner bytes are bound: changing one owner's `createdAt`, or adding a final newline, at decision gives `stale:changed:store/journal.lock`.
- **Holds:**

  | Case | Result |
  |---|---|
  | second wrapper on the same object while held | `hold` |
  | stale handle's `release` after reacquisition | does not free the new hold |
  | stale handle's `decide` | `hold_generation` |
  | old confirmation on the new handle | `confirmation` |
  | uppercase, trailing-space or two-argument confirmation | `confirmation` |
  | any decide after the first | `consumed` |
  | decide after own release | `hold_generation` |
  | failed acquire | releases cleanly |
  | same inputs after reacquisition | a different digest (generation is included) |

- **Changed inputs:**
  - Changed temp → `changed:store/record.json.staging`.
  - Resealed stage → `changed:store/transaction.staging`.
  - Password change → `invalid_stage`; store ID change → `registration`; non-strict scope → `scope`.
  - A reordered replacement inventory array, or a byte flipped and restored before decision → `unchanged` (order independence; the restoration limit).
- **Re-entrancy:** a Buffer whose own `length` accessor releases and reacquires during the decision read leads to an outer `hold_generation` (the second hold check works). A getter calling the handle's own `decide` gets `consumed` inside, and the outer call completes.

### Snapshot classification and preservation [CODE, RAN]

| current / snapshot / temp | classification | stage label | decision |
|---|---|---|---|
| parent / parent / – | current | roll_forward_eligible | **roll_forward_eligible** |
| parent / parent / child | current | roll_forward_eligible | **roll_forward_eligible** |
| child / child / – or child | current | already_installed_clear_stage | **already_installed_clear_stage** |
| parent / missing | missing | roll_forward_eligible | foreign_preserve |
| parent / child | snapshot_ahead | roll_forward_eligible | foreign_preserve |
| parent / resealed parent | snapshot_diverged | roll_forward_eligible | foreign_preserve |
| parent / `{}` | foreign_or_invalid | roll_forward_eligible | foreign_preserve |
| child / parent | export_pending | already_installed_clear_stage | foreign_preserve |
| descendant / descendant | current | foreign_preserve | foreign_preserve |
| missing / any | foreign_or_invalid | foreign_preserve | foreign_preserve |

Only a `current` export keeps a positive label. Every label is a diagnostic. No result grants cleanup, replay or installation.

### Cost [RAN]

| Path | Stage evidence | Classification | Per observation | Acquire + decide |
|---|---|---|---|---|
| current missing | 3 | 0 | 3 | 6 |
| snapshot missing | 3 | 1 | 4 | 8 |
| parent or child, current export | 3 | 2 | 5 | 10 |
| descendant | 5 | 2 | 7 | 14 |

A wrong confirmation costs 0. Classification adds up to 2 derivations per observation, so a bundled session now costs **6–14** scrypt derivations, up from 6–10.

## 3. Simulated limitations (exercised) versus real filesystem requirements

| Limitation | Probe result | Real requirement |
|---|---|---|
| Exclusion is per object and per module instance | A byte-preserving clone of the source acquires an independent hold while the original is held, and both decide `unchanged` (`claude21-clone-results.json`). A **second module instance** acquires over the same held object (generations 150 and 1); both decide. | Exclusion must come from real advisory locks held continuously, not object identity. |
| Generations are local | **Two fresh module instances given identical inputs mint identical confirmations, and one instance's confirmation is accepted by the other's handle.** | Bind the hold to unique, verified lock evidence (owner instance plus lock-file generation, or a random nonce) that the confirmation covers. |
| Restoration invisible | A byte flipped and restored → `unchanged`. | Continuous locks across observe → decide → act, and a recheck immediately before each durable step. |
| Owners are structural | Identity consistency only; no liveness; `createdAt` and an empty `pidNamespace` are accepted. | PQ-17 liveness classification through the single recovery dispatcher. |
| Trusted enrollment and keys | `source.keys` and `source.enrollment` are presence-checked only. | Separate validation of the source schema version and enrollment. |
| Inventory is a declared list | Rows are supplied, not enumerated. | Enumerate each namespace directory and refuse unknown entries (including temp files and other operations), with descriptor and identity checks. |

My `claude21-probe-results.json` field `holds.cloneIndependentHold = threw:unavailable` is a harness artifact: `structuredClone` turns Buffers into `Uint8Array`s, which the model correctly refuses. The byte-preserving supplement `claude21-clone.cjs` gives the real result above.

## 4. Findings (severity-ranked)

| ID | Severity | Location | Finding | Recommended patch |
|---|---|---|---|---|
| R21-1 | Low — boundary for any future use | `holds` WeakMap and module-level `generation` | Exclusion and confirmation uniqueness hold only within one module instance and one state object. Demonstrated: clone holds, a second instance holding concurrently, identical confirmations across instances and cross-acceptance. Documented as a model limit; no authority follows today. | Before any adapter use, derive the hold token from real lock evidence: owner record digests plus a lock-file generation, or a 128-bit random nonce written into the held lock. Include it in the bundle so every confirmation is unique per real hold. |
| R21-2 | Info | `inventory()` copy | Size and copy rely on the supplied Buffer's `length` property, which an own accessor can override. Under-reporting throws a raw `RangeError` ("offset is out of bounds"); over-reporting zero-pads, so the recorded size and digest could cover bytes never observed (here refused later as `metadata_encoding`). Rows are trusted model input, and a real adapter would create its own Buffers. | Copy with `Buffer.from(value)` or `new Uint8Array(value)` (internal length) and take size from the copy, or require adapter-created Buffers only. |
| R21-3 | Info | `acquire()` errors | Non-`Refusal` exceptions escape `acquire` with raw messages (the `RangeError` above), while `decide` maps them to `unavailable`. | Wrap `acquire` failures as `unavailable`, as `decide` does, so reasons stay a closed set. |
| R21-4 | Info | holds | A handle that is never decided or released blocks every later `acquire` on that object indefinitely (no expiry). That is acceptable in memory, but a real adapter must tie hold lifetime to the lock file and process. | Document this; a real lock adapter releases on process exit. |
| R21-5 | Info | partial reasons | Confirmed REVIEW20 R20-4: the first failing check wins, so reasons are a lower bound. | Keep documented. |
| R21-6 | Info — cost | classification | Up to 2 extra scrypt derivations per observation (6–14 per session). | Include in the KDF/unlock decision. |

**No correctness or safety bug found.** The R20 items are addressed as stated: R20-1 has no callback in the new model and binds holds to owner bytes, generation and confirmation within the model; R20-2 adds strict JSON before AAD and fingerprinting; R20-3 gives stale reasons without labels; R20-4 is documented; R20-5's cost is measured above.

## 5. What remains before a disposable read-only inventory adapter
1. **Hold identity (R21-1):** bundle a unique hold token derived from real lock state, so confirmations cannot collide across instances or processes.
2. **Adapter-owned bytes (R21-2, R21-3):** the adapter reads with its own Buffers and a fixed maximum, and every unexpected error maps to `unavailable`.
3. **Read protocol per slot:**
   - Open `O_RDONLY | O_NOFOLLOW` (plus `O_NONBLOCK` to avoid FIFOs).
   - `fstat` on the descriptor: regular file only, size ≤ the slot limit before reading.
   - Read exactly `st_size` and confirm EOF.
   - `fstat` again (same dev, ino, size, mtime/ctime).
   - Record dev and ino in the entry.
   - `ENOENT` maps to absent only for the three optional slots.
4. **Directory enumeration:** list `source/`, the registry and snapshot namespaces, `authority/` and `store/` with `readdir` plus `lstat`. Refuse any name outside the 13 slots or the documented, immutable source files. Bind each listing in the bundle so an extra file changes the digest.
5. **Root pinning:** open each root directory once, verify it is a real directory (not a symlink) owned by the expected user, and resolve slots relative to the held directory descriptors (or verify `realpath` before and after).
6. **Proof of no writes:** the adapter test harness snapshots the disposable tree (names, inode, size, mtime, content hash) before and after and requires equality. No `open` with write flags, no `unlink`, no `rename`.
7. **Platform notes:** test `O_NOFOLLOW` and FIFO behaviour on both macOS and Linux; Codex's Mac lacks `/bin/ps` here, so owner liveness stays out of scope.
8. **Out of scope until later gates:** real locks, liveness, recovery dispatch, confirmation UX, and any write, cleanup or replay.

## 6. Smallest next disconnected step
**A read-only inventory adapter restricted to disposable `mkdtemp` fixtures, still not connected to the model's holds or to any real session.**
- `observeInventory(roots)` returns rows in the exact `{name, type, value}` shape the bundle already accepts, plus `{dev, ino}`, following the read protocol in §5.3–5.5. It never writes.
- Vectors:
  - a symlink slot, a FIFO slot and a directory slot
  - an extra file in each namespace
  - an oversized file and a file grown or replaced between `fstat` and read (simulated with a fixture swap)
  - `EACCES` via `chmod 000` (when not root) → unavailable
  - `ENOENT` only for the three optional slots
  - inode-swap detection
  - the tree snapshot identical before and after
  - feeding the adapter output into `createModel` → `unchanged:roll_forward_eligible` on the clean fixture
- Separately, replace the module-local generation with a random per-hold nonce bound into the bundle, with a cross-instance vector proving distinct confirmations (R21-1).

Files in this directory: `REVIEW.md`, `pq18-reviewed.sha256`, `reproduced-counts.txt`, `claude21-probe.cjs`, `claude21-probe-results.json`, `claude21-clone.cjs`, `claude21-clone-results.json`, `claude21-bundle-digest.py`, `independent-bundle-digest.txt`.
