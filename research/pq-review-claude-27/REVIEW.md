# Claude review 27 — local-node observations and pending evidence

This is a review only. No code under review was modified. No external RPC, live wallet, real funds, deployment, wallet signing or transaction bridge was used. I did not run the EDR driver because its native binding was unavailable on Linux (§4). Fixtures were created under private temporary parents, and shared temporary paths were compared before and after but never swept. Nothing was committed or pushed. Adoption, execution and physical gates stay open.

## 1. Revisions and integrity

| Item | Value | Source |
|---|---|---|
| Remote `research/pq18-recovery-progress` | `bb52387753e88578cddb6d2c658df178ade3560c` | `git ls-remote` |
| Fresh disposable clone HEAD | `bb52387753e88578cddb6d2c658df178ade3560c` (parent `846f470`) | clone `git rev-parse` |
| Mac checkout (stale, review location only) | `68533dbf2efd3bf673f5295b2baa211dcf9a4a18`; no tracked modifications | `git status --porcelain` |

| Check | Result |
|---|---|
| `pq-18/results/current-revision-review.sha256` | 104/104 OK |
| `results/source-sha256.json` | 52/52 OK |
| 30 baseline pins (`pq-16`, `pq-17`; list `44e34a33…`) | 30/30 OK |
| `../pq-review-claude-26/pq18-reviewed.sha256` vs `846f470` tree | 156/156 OK |
| Same list vs `bb52387` | 145 unchanged. 11 changed: ROADMAP-STATUS, ROADMAP, TESTNET-MVP, CLAUDE-NEXT-REVIEW, JOURNAL-V3-PROPOSAL, README, journal-v3-disposable, journal-v3-inventory-tests and three result files. All are expected |
| Twelve committed review-26 files vs the hashes I recorded at review 26 | 12/12 identical |
| Untracked originals of reviews 22–26 in the Mac checkout | 48/48 identical |
| Runtime imports | None outside `research/`. The new modules are imported only by `local-node-tests.cjs` |
| Observe, decision, assembler, plan and proofs code since `846f470` | Unchanged. Code changes are limited to +1 line in `journal-v3-disposable.cjs`, the inventory tests and three new local-node files |
| Runnable `.cjs` in the Linux copy vs clone | 173/173; aggregate `68cc7cf62217cbbbb1b45cad9cb3ba0e11c7ce8e3609a37672afe407691fc091` |

`pq18-reviewed.sha256` here has 176 entries, with paths relative to `research/pq-18`. It contains the review-26 list recomputed at `bb52387`, plus REVIEW26-RESPONSE, LOCAL-NODE-CAPABILITIES, LOCAL-NODE-RESULTS, the three local-node sources, two local-node result files and the twelve review-26 files. File sha256: `225f6fd72ba62dd1755a4a5dac898aeb4e58cecbfec5cabb16d08f21a45be9a1`.

## 2. R26-2 on non-root Linux (`claude27-mask-check.cjs`)

Each mask ran in a child process with its own private TMPDIR. The mask stayed active through creation, disposal and the leftover check.

| umask | descriptors held | lock mode | dispose | descriptors after | root / lock after | parent entries |
|---|---|---|---|---|---|---|
| 0277 | 7 | 600 | ok | 0 | absent / absent | none |
| 0377 | 7 | 600 | ok | 0 | absent / absent | none |
| 0022 | 7 | 600 | ok | 0 | absent / absent | none |

`strace` under 0277 shows `fchmodat(retire-X, 0700) = 0` before each `renameat`. Both renames succeed and both retirement directories are removed. The repository's two new umask tests also pass here: inventory 106/106. **R26-2 is closed on Linux.**

The review-26 wording in JOURNAL-V3-PROPOSAL accurately states each point, so no wording change is needed:
- only `released` completes a review;
- release cannot rehabilitate a stale decision;
- delete-first recreation can reuse an inode;
- the wrapper's exit error takes precedence.

No new preservation or isolation defect was found. **The fixture reader stays frozen.**

## 3. Suite reruns (non-root Linux)

Platform: Linux 6.8.0-149 aarch64, uid 1001, umask 0022, ext4, Node v22.23.5. All runs started from the repository root with PQ-01/PQ-07 dependencies symlinked from the Mac checkout.

| Group | PASS |
|---|---|
| inventory 106, bundle 52, stage 90, codec 36, exact bytes 26, model 66 | 376 |
| Eleven unchanged suites (snapshot-classifier 26, evidence 33, store-identity 13, sealed-crash 4, assembler 32, sealed-journal 36, authority 13, inclusion 32, plan 54, plan-crash 27, assembler-flow 14) | 284 |
| local-node | **0. Did not load (see §4)** |
| **Total** | **660** = 689 (Mac) − 29 local-node |

Seventeen suites exited 0 with no failures and no skips. Reported separately, and not counted as readiness:
- **Fabricated ready flow:** 14 assembler-flow checks use a synthetic clear pool.
- **Simulated metadata:** inventory `timingTrials`.
- **Platform data:** 187/200 same-size rewrites left both times unchanged; minimum ctime step 1 ms.
- **Synthetic enrollment and injected errors:** belong to the local-node suite, which was not reproduced. The injected errors in my probe (§5) are labelled per case.

## 4. Missing client support (reported separately)

`node research/pq-18/local-node-tests.cjs` fails at module load, before preflight: `Cannot find native binding` (`claude27-local-node-linux-error.txt`). The causes are:
- The Mac's `pq-01/node_modules/@nomicfoundation` contains only `edr-darwin-arm64`. The lock file lists `edr-linux-arm64-gnu` and `edr-linux-x64-gnu` 0.26.0, but npm installs only optional packages that match the host platform.
- A locked install in the throwaway copy was not possible. On the VM, the proxy returned 403 for the npm registry. On the cloud copy, bash network access is off for this account. I did not route around either restriction.

Consequences:
- No real EDR provider ran on Linux. The 29 local-node checks, preflight, chain pin, driver/observer separation at runtime and the three-process normalized comparison are **not independently reproduced**.
- Getting the Linux EDR rerun needs either network access for package installs in a disposable session, or an attached copy of the locked `@nomicfoundation/edr-linux-arm64-gnu@0.26.0` package.
- The Mac `node_modules` also holds Finder-style duplicates (`index 2.js`, `edr.darwin-arm64 2.node`, `package 2.json`). That tree is not a pristine `npm ci` output.

## 5. Independent checks without EDR

### 5.1 Driver, preflight and committed Mac traces (read)

- **Separation.** The observer gets `restricted()`, a method allowlist of read calls only. The test asserts that `evm_mine` and `eth_sendTransaction` are refused through it. Injected faults wrap the restricted reader, never the raw provider. Test traffic uses Hardhat's built-in unlocked accounts (public test keys, node-internal signing). This is not Phil wallet signing.
- **Chain pin.** `preflight` asserts 31337 before anything else, and `collect` keeps its own chain gate. The committed `wrong chain` trace has 0 attempts and `invalid_input`. `inspectPending` independently re-asserts 31337 and genesis.
- **Preflight.** `local-node-capabilities.json` was written at head 0x0, before setup. Proof is `object`; unknown receipt/transaction is `null`; the three count views are strings; `eth_pendingTransactions` is a list; `txpool_*` are `unsupported`, a different outcome from empty. Note: preflight writes into `results/`, so it must run only in a throwaway copy, which is what LOCAL-NODE-RESULTS says to do.
- **Sanitized traces.** `local-node-tests.json` has 12 traces and 15 matrix samples (45 cells). Every one is non-executable with `pendingRelay: unknown`. Sources are labelled `EDR` or `injected …`. It contains no addresses, keys or mnemonic text; the only hashes are genesis, block and transaction hashes.
- **Reverted receipt.** `included_reverted_local`, relay nonce 0→1, wallet nonce unchanged. Withholding the receipt gives `missing_after_observation` → `receipt_data_uncertain`.
- **Behind and alternate head.** The snapshot revert leaves head 1 below the prior inclusion at 2: `regressed` → `head_below_previous_inclusion`. A new block at height 2 gives `orphaned_local`. The old branch's checkpoints give `checkpoint_conflict`.
- **Missing, pruned and unavailable views.** `pruned checkpoint` hides one block number, so it is an injected omission, not real pruning (EDR offers no pruning mode). Unavailable proofs, a clock shift and a wrong code hash each fail after exactly 3 attempts.
- **Pending matrix.** Queued nonce 2 is present while pending = latest = 0. A partial prefix gives pending count 1. Replacements give `competing_views` between samples and `different_candidate` when stable. Mining during sampling and a moved head both give `pool_evidence_unavailable`. After mining, all three slots are `nonce_consumed`, with relay nonce 3 and wallet nonce 0.

### 5.2 Scripted-RPC probe of `local-pending.cjs` (`claude27-pending-probe.cjs`)

The probe uses a mock provider over the repository's synthetic MPT fixture, where the proof-derived relay nonce is 4. **This is not EDR evidence.**

| Case | Result |
|---|---|
| Relay nonce 4, empty pool | all `nonce_consumed` |
| Relay nonce 4, candidates at 4 and 5, pending 6 | all `nonce_consumed`. **The candidates are never reported** |
| Queued nonce 6, pending = mined | all `nonce_consumed`. Invisible |
| Pool entry below the mined count; latest ≠ numbered; pending < mined; leading-zero count; head moves after the first sample; pending entry with a block number; 257 entries; count 0 contradicting proof nonce 4 | all `pool_evidence_unavailable` |
| Pending count changes between samples | all `pool_changed` |
| Only another sender's entries | ignored; all `nonce_consumed` |
| Copied observation; observation collected for another scope; duplicate or short reference list | `pool_evidence_unavailable` with 0 RPC calls |
| Hanging pool read | unavailable after 2002 ms; **1 provider promise left unresolved** |
| Every call takes 1.9 s | completes in 24.8 s over 13 calls; no overall deadline |
| 400 randomized pools | 0 executable, 0 non-`unknown`, 0 non-blocked, 0 unknown reasons |
| Source scan | no `clear` value and no `executable: true`; reads only the four allowed methods |

No positive plan is inferred anywhere: neither in the source, the committed traces, nor the probe.

## 6. Findings

- **R27-1 (decision coverage).** Of the seven chain-valid EDR traces, four are stopped by the synthetic intent stub at `intent_evidence_incomplete` (decision.cjs line 34): stable, mined revert, alternate block, and replacement mined. The traces never reach the relay rules: predecessor unresolved, relay gap, relay conflict, the revert → `review_revocation` branch, and any orphan-specific handling. `orphaned_local` has no dedicated rule; today it is blocked only because intents are incomplete and `pendingRelay` is always `unknown`. The A2 traces are good evidence about what the collector observes. They are not evidence that chain state alone would stop a retry.
- **R27-2 (fixed absolute slots).** The diagnostic always inspects nonces 0–2. With any relay that has mined three or more transactions, the next real nonce and its predecessors are never inspected. It remains safe because everything stays blocked, but it cannot inform A3 beyond a fresh account.
- **R27-3 (time bound).** Each call has a 2 s deadline, but there is no overall deadline (about 26 s worst case with 13 calls), and a hung provider call is not cancelled. This is already disclosed for cancellation. An overall budget is also needed.
- **R27-4 (hash-only identity).** `occupied_local` compares the hash reported by the provider against a laboratory reference. The signed fields (sender, nonce, recipient, data, fee) are not recomputed from raw bytes. That is acceptable for a labelled lab diagnostic and insufficient for A3.
- **R27-5 (no predecessor logic).** Slots are labelled independently. In the "missing predecessor 1" sample, nonce 2 reads `occupied_local` while nonce 1 is missing, and no gap is flagged. This is harmless now and must be explicit in any A3 policy.
- **Confirmed (Mac EDR, not reproduced on Linux).** A queued higher nonce coexisted with latest = pending = 0. Pending counts cannot establish an empty pool or free nonces.

## 7. A3: minimum trusted local relay history and account-wide predecessor policy

A node can report only its own pool, at a moment, through a provider the system has to trust. Below is the minimum I think a supported, non-synthetic A3 review path needs. It is a specification target, not an implementation.

**Relay history, the minimum record set.** One durable, append-only ledger per relay key, with a single writer:
1. **Write ahead:** record every attempt before broadcast. The record holds chain ID, genesis, relay address, nonce, the full signed raw bytes and the hash derived from them, fee fields, the operation and digest binding, and the head at submission.
2. **Replacements:** record each replacement as a new attempt linked to the attempt it supersedes at the same nonce.
3. **Outcomes:** record each outcome with its evidence, either a receipt at a named block hash or `unknown`. An attempt whose send outcome was lost in a crash counts as possibly broadcast.
4. **Continuity:** the ledger must cover every nonce from a proof-anchored floor (the relay nonce at a chosen depth) up to its highest entry. A gap, a missing durable flush or a second writer makes the history incomplete.

**Predecessor policy across the account,** for target nonce *n* and proof-derived relay nonce *m* at H:
- Every *k* in [*m*, *n*) needs a ledger record whose latest attempt has a known status. If any is missing, block with `predecessor_unknown`.
- A record at *k* ≥ *m* with an unknown outcome or still pending makes the account busy. No new operation is allowed. Exact rebroadcast or replacement of a recorded attempt stays outside A3.
- The node's pool is corroboration only. A hash in the node that the ledger lacks means `foreign_candidate`, so block. A ledger attempt missing from the node remains `unknown`, never clear.
- A nonce consumed by a transaction the ledger doesn't hold means the relay key has been used elsewhere. Stop the whole account.
- An orphaned prior inclusion reverts that nonce to pending until it is re-included or provably superseded.
- The inspection window must be relative to the target, covering [*m*, *n*]. Fixed absolute slots are not enough (R27-2).

**The most a positive result can claim** is "no known outstanding local attempt", meaning the ledger is complete and consistent with the proof and the node view. It cannot establish global absence, another node's pool or finality. Even that label needs reviewed authority before `decide` may treat it as anything other than `unknown`.

## 8. Next milestone: relay ledger and predecessor reconciliation (A3 evidence), one cohesive packet

1. A disposable, append-only relay ledger fixture with a write-ahead contract and single-writer ownership. Reuse the frozen fixture reader's hold discipline; do not extend the reader.
2. A read-only reconciler covering [*m*, *n*]. It recomputes transaction hashes and fields from raw bytes and returns named blocks for every predecessor condition in §7. It uses an overall time budget as well as per-call deadlines.
3. EDR scenarios run by the driver:
   - restart before or after broadcast;
   - replacement chains;
   - foreign nonce consumption;
   - orphaned and re-included attempts;
   - missing or extra ledger records;
   - two concurrent operations;
   - relay nonce ≥ 3, to exercise R27-2.
4. Decision traces with complete synthetic intents, so the relay rules are actually reached (R27-1), with every outcome still blocked or waiting.
5. Reproduce on Linux with locked EDR binaries and compare three fresh processes. Normalized outcomes must match the Mac.

Exit criteria for the packet: every row ends in a named block or wait; no `clear_local` reaches `decide`; no transaction authority.

## 9. Gates

- A1: reader frozen; cleanup fix confirmed on Linux.
- A2: local EDR evidence exists on the Mac and is not reproduced on Linux.
- A3: no supported positive path.
- A4–A6, F1, F2 and F02-06 remain open.
- Adoption, execution and physical gates remain open.
- Suite counts are not readiness.

## 10. Files

| File | Purpose |
|---|---|
| `REVIEW.md` | this review |
| `pq18-reviewed.sha256` | 176-entry manifest at `bb52387` |
| `reproduced-counts.txt` | per-suite counts and platform data |
| `claude27-mask-check.cjs`, `claude27-mask-results.json` | R26-2 confirmation, including sanitized strace |
| `claude27-pending-probe.cjs`, `claude27-pending-probe-results.json` | scripted-RPC probe of the pending diagnostic |
| `claude27-inventory-tests-linux.json` | inventory suite result from the Linux rerun |
| `claude27-local-node-linux-error.txt` | native-binding failure (home path redacted) |
