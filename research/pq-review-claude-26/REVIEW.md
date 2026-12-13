# Claude review 26 — disposable review lifecycle and testnet exit criteria

Review only. No code under review was modified. No live wallets, provider access, signing, transaction execution, export, migration or deployment. Only test-owned fixtures were used, created under an isolated private parent; shared temporary paths were compared before and after and never swept. Nothing was committed or pushed. Adoption, execution and physical gates stay open.

## 1. Revisions and integrity

| Item | Value | Source |
|---|---|---|
| Remote `research/pq18-recovery-progress` | `846f470b215713dd8240b462b03040210e4cdc67` | `git ls-remote` |
| Fresh disposable clone HEAD | `846f470b215713dd8240b462b03040210e4cdc67` (parent `d7fe9ca`) | clone `git rev-parse` |
| Mac checkout (stale, review location only) | `68533dbf2efd3bf673f5295b2baa211dcf9a4a18`; no tracked modifications; only untracked review directories | `git status --porcelain` |

| Check | Result |
|---|---|
| `pq-18/results/current-revision-review.sha256` | 96/96 OK |
| `results/source-sha256.json` | 49/49 OK |
| 30 baseline pins | 30/30 OK |
| `../pq-review-claude-25/pq18-reviewed.sha256` vs 846f470 | 130 unchanged, 13 changed. All 13 are expected for this checkpoint: ROADMAP-STATUS, ROADMAP, CLAUDE-NEXT-REVIEW, JOURNAL-V3-PROPOSAL, README, journal-v3-bundle(-tests), journal-v3-disposable, journal-v3-inventory-tests, three result files and the review hash list |
| Ten committed review-25 files vs hashes recorded at review 25 | 10/10 identical |
| Untracked originals of reviews 22–25 in the Mac checkout vs the new manifest | 36/36 identical |
| Runtime imports | None outside `research/`. Only pq-18 modules, tests and past review probes import `journal-v3-{disposable,bundle,fixture-review}` |
| Runnable `.cjs` in the Linux copy vs clone | 170/170 identical; sorted aggregate `b240bf4c4c55570103940701070d6e6de3e92740701ce895e626c52a86f67a4b` |

`pq18-reviewed.sha256` here has 156 entries (paths relative to `research/pq-18`): the 143 from review 25 recomputed at 846f470, plus `REVIEW25-RESPONSE.md`, `../TESTNET-MVP.md`, `journal-v3-fixture-review.cjs` and the ten review-25 files. File sha256 `ea947d58238100f54fea1328424f5aac5ccaa36b00a01d1516793edeb3ce6e70`; 156/156 OK in the clone.

## 2. Suite reruns (actual, non-root Linux)

Platform: Linux 6.8.0-149 aarch64, uid 1001, umask 0022, ext4 temp, Node v22.23.5; `mkfifo`, `ps` and `strace` available. Commands ran from the repository root with PQ-01 and PQ-07 dependencies linked. `TMPDIR` pointed at a private 0700 parent; it held 0 entries afterwards and shared `phil-*`/`claude26-*` names went 0 → 0.

| Suite | PASS | Notes |
|---|---|---|
| journal-v3-inventory | 105 | `skipped: []` |
| journal-v3-bundle | 52 | |
| journal-v3-stage | 90 | word "skip" appears in test names only |
| journal-v3-codec | 36 | |
| exact-bytes | 26 | |
| tests (model) | 66 | |
| snapshot-classifier 26, evidence 33, store-identity 13, sealed-crash 4, assembler 32, sealed-journal 36, authority 13, inclusion 32, plan 54, plan-crash 27 | 270 | prior suites |
| assembler-flow | 14 | **synthetic ready flow** |
| **Total** | **659** | = Codex's 375 fresh + 284 prior; 645 excluding the synthetic flow |

All 17 exited 0 with 0 failures. Separately reported, not counted as evidence of readiness:
- **Simulated metadata:** inventory `timingTrials` are labelled `simulated equal` (4 × 40); wrapped refusals 80/80, unwrapped accepts 80/80.
- **Platform data:** `modeEvidence` filesystem for 1000/2000/4000; 193 of 200 same-size rewrites left both times unchanged; minimum positive ctime delta 1,000,000 ns.
- **Synthetic ready flow:** the 14 assembler-flow checks use fabricated evidence.

## 3. Timestamp pinning, masks and cleanup (probe `claude26-probe.cjs`)

Five runs. Runs 1–3 used probe v1; v2 and v3 only added refusal-site accounting. v0 (`7ec51af5…`) had a harness bug: a write callback returned a Buffer, so the reviewed wrapper correctly refused it with `unavailable` and the probe aborted. Its isolated parent was verified as created by that run (uid 1001, every entry newer than the transfer, path printed by the run) and removed; nothing outside it was touched. Shipped v3 is `53bcff6672f7280804da6d90a553530feb3857477039f22dea1231c81dce9920`. Results were identical across runs except for the same-tick tallies.

### 3.1 Pinning

| Case | Result (5 runs) |
|---|---|
| Delayed restore after ≥3 ms (nonce rewrite, link/unlink, chmod round-trip, rename round-trip, truncate+rewrite), 5 × 20 | **0/100 accepted** in every run (R25-1 closed for delayed restores) |
| Same-tick restore right after creation, 5 × 100 | **494, 488, 493, 492, 490 of 500 accepted**. Every accepted case had ctime *and* mtime unchanged; every refusal had a changed time |
| `utimes` to now; `utimes` back to the original mtime | both refused (ctime advanced) |
| Wrapper: callback unlinks the lock | refused on exit; later reads refused |
| Wrapper: callback throws, lock intact | callback's own error propagates; later read OK |
| Wrapper: callback throws **and** unlinks the lock | `unavailable` from the exit check replaces the callback's error |
| Wrapper: chmod round-trip inside callback after 3 ms | refused on exit (R25-4 closed) |
| In-tree `store/journal.lock` byte flip | sibling stays valid (epoch 0); inventory row changes; the model refuses at acquisition (`metadata_encoding`). Harness sibling and in-tree owner records are distinct |

**R26-1 (limit, confirmed).** Pinning detects a restore only once it crosses the kernel's coarse timestamp tick. On this host ~98 % of same-tick restores were indistinguishable from no change. REVIEW25-RESPONSE already says "Same-tick restoration remains possible"; these numbers measure that statement on Linux. It is a cooperative-fixture limit, not an adversarial boundary.

### 3.2 Creation masks (child process; private TMPDIR per mask inside the isolated parent)

| umask | create | modes lock/root/store | dispose | leftovers |
|---|---|---|---|---|
| 000, 022, 077 | ok | 600/700/700 | ok | none |
| **277, 377** | ok | 600/700/700 | **`unavailable`** | whole tree (6 dirs) + sibling lock |
| 777 | `unavailable` | — | — | none |

**R26-2 (reproducible cleanup defect).** Under a persistent umask of 0277 or 0377, `retire()` builds its directory with `mkdtempSync(file+'.retire-')`, which honours the umask and gives mode 0500 or less. `rename` into it then fails with EACCES for both the root and the lock (see `claude26-strace-umask277.txt`). The empty retire directories are then removed. Failure is closed: nothing is deleted or lost. However, the handle is revoked, so its own fixture and a stale sibling stay in the temp parent with no supported cleanup. The repository test `restrictive umask still gives a private writable sibling` restores the umask *before* `disposeDisposable`, so it does not cover this. A plausible narrow fix is to `chmod` the retire directory to 0700 immediately after `mkdtemp` (it is a new private directory) and add a test that disposes under 0277. That fix is not applied here.

### 3.3 Cleanup with descriptors, swaps and injected failures

| Case | dispose | fd Δ | Preservation evidence |
|---|---|---|---|
| Success | ok | −7 | root, lock and retire dirs all gone |
| Root swapped before rename | `unavailable` | −7 | foreign directory preserved as `…retire-*/entry` (dir 0700, inode = foreign); our original at the `.ours` path keeps its inode; lock removed |
| Lock swapped before rename | `unavailable` | −7 | foreign lock preserved in the retire dir; original inode at `.ours`; root removed |
| Injected lock unlink failure | `unavailable` | −7 | lock entry in the retire dir has the original lock inode; root removed; handle revoked |
| Injected root removal failure | `unavailable` | −7 | retire entry has the original root inode; lock removed; handle revoked |
| Injected lock rename failure | `unavailable` | −7 | lock left at its original path; root removed; handle revoked |

All seven descriptors (six directory pins and the lock) are closed on both success and failure; the overall fd delta was 0 in every run. "Private" retirement means a fresh 0700 sibling `<target>.retire-XXXXXX` in the *same* temp parent, not a separate private parent, and its mode depends on the umask (R26-2).

### 3.4 Accounting in the isolated parent (run 5; other runs differ only in same-tick refusals)

| Category | Count | Origin |
|---|---|---|
| fixture trees | 116 | delayed restores 100, same-tick refusals 10, `utimes` 2, wrapper exits 3, sibling replaced with identical bytes 1 |
| sibling locks | 115 | same, minus the 2 wrapper cases that deleted the lock, plus the lock-rename failure lock |
| retirement dirs | 4 | two swaps, two injected failures |
| originals moved aside by the swap simulation | 2 | |
| child umask private dirs | 6 | 277 and 377 each hold one tree + lock |
| child-exit private dir | 1 | tree, lock and work dir from the exited child |
| probe work dir | 1 | |
| unclassified | **0** | |

Refusals by call site (run 5): 100 + 10 + 1 + 1 + 1 + 1 + 1 + 2 + 3 + 1 = 121, matching the dispose log. Every leftover is a deliberate preservation by a refused disposal. The parent was removed only after this accounting; shared temp was unchanged in every run.

## 4. Fixture-review bridge and guarded model

| Scenario | decide | release |
|---|---|---|
| Happy path | `unchanged / roll_forward_eligible` | `released`; second release `stale/hold_generation`; decide after release `stale/consumed` |
| Verifier false at acquire / acquired | acquisition throws `hold_lost` | — |
| Verifier false at decide / decided | `stale/hold_lost` | `stale/hold_lost` |
| Verifier false only at release | `unchanged` | `stale/hold_lost` |
| Direct drift before decide | `stale/hold_lost` | `stale/hold_lost` |
| **Direct drift after decide** | `unchanged` | `stale/hold_lost` |
| Direct drift restored before decide | `unchanged` | `released` |
| Identical-byte wrapped write (epoch change) | `stale/hold_lost` | `stale/hold_lost` |
| Sibling replaced with identical bytes | `stale/hold_lost` | `stale/hold_lost`; dispose then preserves tree and foreign sibling |
| **Unlink + recreate target, identical bytes** | `unchanged` | `released` |
| Wrapped write via a different handle into the reviewed tree | `stale/hold_lost` (content drift) | `stale/hold_lost` |
| Drift injected during the post-capture reread | acquisition throws `hold_lost`; reservation ended | — |
| Bad context (`operationId '2'`) | acquisition throws `unavailable`; reservation ended; reacquire OK | — |
| Duplicate acquire / dispose while reserved | both `unavailable`; handle still usable | — |
| Reacquire | new confirmation; old confirmation `stale/confirmation` | |
| Never released | dispose refused, fixture stays on disk; dispose OK after release | |
| Child exits mid-review | exit 9; tree, lock and work dir remain; lock holds the child's nonce; `O_EXCL` gives EEXIST; pid gone | |
| Unguarded model after file drift | `unchanged` | returns |
| Aliasing | inventory frozen; values are not Buffers; nothing mutable to alias | |
| Separation | nonce, writeEpoch and lock inode absent from review and confirmation; confirmation `REVIEW-PQ18 <hex>`; session keys `review, confirmation, decide, release`; decision keys `status, label`; no functions | |

**R26-3 (contract clarity).** `decide` can return `unchanged` and then `release` can report `hold_lost`. A decision is provisional until release succeeds. Nothing returned confers authority, but any future consumer must treat `released` as the only success signal. This should be stated in the contract text.

**R26-4 (identity limit).** The bridge compares fresh rows, including dev and inode, so a rename from a temp file is detected (as the repository test shows). On ext4, unlink-and-recreate reused the inode number in 200/200 trials, and in 194/200 all timestamps including birth time were also equal. Such a same-tick ABA replacement is indistinguishable from no change, and it was accepted through release. This is the same class as the acknowledged "direct write restored between samples". The REVIEW25-RESPONSE line "tests cover … inode swaps" should be scoped to swaps where both files coexist.

**R26-5 (minor).** In the wrapper, an exit-check failure replaces the callback's own exception. This is diagnostic only.

The unguarded model has no filesystem link, as designed. The bridge is the only path that rereads files.

## 5. Freeze decision

- No reproducible defect lets a disposal delete a replacement or foreign entry, leak descriptors or touch paths outside the fixture's parent.
- One reproducible **isolation/cleanup** defect exists: R26-2, under a persistent restrictive umask.
- **Recommendation:** freeze the fixture reader after a single bounded change for R26-2 (retire directory mode plus one test). R26-1 and R26-4 are documented limits, not freeze blockers. R26-3 and R26-5 are wording changes.
- No further fixture features. Linux review of the A1 checkpoint is satisfied for this checkpoint subject to R26-2.

## 6. Milestone A exit criteria vs repository evidence

| Gate | Evidence in repo at 846f470 | Assessment |
|---|---|---|
| A1 | Mac and now Linux reruns; same-tick limit measured; ownership protocol not specified | Close after R26-2 and the contract notes; runtime ownership stays open by design |
| A2 | `observe.cjs` asserts chain 31337 (line 17); trust is "Local RPC headers; MPT-verified state; provider-observed receipts; no consensus finality"; collector evidence is synthetic | Open |
| A3 | `observe.cjs` line 96 returns `pendingRelay:'unknown'`; TESTNET-MVP says "Blocked by unknown pending evidence" | Open, and the hardest gate |
| A4 | F1/F2 open | Open |
| A5 | Design and partial fixtures; 2 MiB export limit unresolved | Open |
| A6 | Open | Open |

The existing performance evidence (`pq-16/RESULTS.md`: 105 transfers, 210 SLH-DSA approvals; `pq-06/RESULTS.md`: 3,282,502 gas for the ETH path) is local-chain measurement, not testnet readiness. 659 passing checks, 14 of them synthetic, say nothing about A2–A6.

### Priority: combined read-only local-node observation + pending-evidence packet

Bounded scope:
1. **Driver/collector split.** A separate test driver owns chain setup, mining, reorgs and mempool injection. The collector has no signing key, no send method and only a read-only RPC allowlist.
2. **Capability report first.** Record for the selected local client which methods it exposes (`eth_getBlockByNumber`, `eth_getProof`, `eth_getTransactionCount` latest and pending, `txpool_*` if any) and their semantics. The gate is that report, not a green run.
3. **Observation traces.** Stable, behind, reorganized, pruned, unavailable and conflicting views, each with bounded retries and a sanitized decision trace. Missing receipts never become consent.
4. **Pending-evidence matrix.** For one relay nonce and every lower predecessor: occupied, replaced, missing, competing and ambiguous. Each cell ends in a named block unless the client can positively establish the fact.
5. **Exit artefact.** A list of facts the node established, facts it could not, and the resulting unavailable plans. No widening of chain acceptance and no manufactured ready fixture.

### Unsupported assumptions a node cannot establish

- **Empty global pool.** A node sees only its own mempool. Absence of a transaction there, or `pending` equal to `latest` nonce, does not show that no competing relay exists elsewhere (TESTNET-MVP says the same).
- **Finality.** A local dev node has no consensus finality. Even on testnet, a provider's `finalized` tag is an assumption about that provider.
- **Provider honesty and completeness.** Headers are provider-supplied. MPT proofs bind state to a header, not the header to the canonical chain.
- **Fee bounds.** A gas sample on one chain configuration does not bound testnet fees, base-fee movement or post-quantum verification cost changes.
- **Timing.** Retries and "stable head" windows are policy choices, not facts the node attests.
- **Local-to-testnet transfer.** Chain 31337 behaviour (instant mining, no p2p propagation, configurable reorgs) is not evidence for public-network relay behaviour.

## 7. Bounded milestone recommendation

1. Apply the R26-2 fix plus a test, and the R26-3/R26-4 wording. Then freeze the fixture reader.
2. Build the A2+A3 read-only local-node packet with the five-part scope above, reviewed as a whole. Success means accurately recorded capabilities and blocks, not a positive plan.
3. Keep A4–A6, Milestone B, F1/F2/F02-06, adoption, execution and physical gates open. No dates or completion percentages follow from suite counts.

## 8. Files in this directory

| File | Purpose |
|---|---|
| `REVIEW.md` | this review |
| `pq18-reviewed.sha256` | 156-entry manifest at 846f470 |
| `reproduced-counts.txt` | per-suite counts and platform data |
| `claude26-probe.cjs` | probe v3 (sha256 `53bcff66…9920`) |
| `claude26-probe-run{1..5}-results.json` | probe outputs, sanitized paths |
| `claude26-inventory-tests-linux.json`, `claude26-bundle-tests-linux.json` | suite result files from the Linux rerun |
| `claude26-strace-umask277.txt` | EACCES on rename into retire directories under umask 0277 |
