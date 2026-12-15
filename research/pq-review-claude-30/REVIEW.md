# Review 30 — contract enrollment and supervised writer restart

- **Reviewer:** Claude. Review only: no code changes, no commits, no pushes.
- **Date:** 2026-12-15 (UTC).
- **Scope:** PQ-18 contract enrollment driver, the enrollment digest kept by the collector, the supervised writer restart, and the review-29 follow-ups.
- **Traffic:** only disposable in-process EDR traffic and test keys are in scope. No public RPC, wallet access, public deployment or transaction bridge was used.

## 0. Identity, integrity, isolation

| Item | Value | Source |
|---|---|---|
| Remote `research/pq18-recovery-progress` | `32fdb93aba0991cb576f9ba3ddd9634a5c82db45` | `git ls-remote` (cloud) |
| Fresh disposable clone HEAD | `32fdb93aba0991cb576f9ba3ddd9634a5c82db45` | `git rev-parse HEAD` |
| Linux-tested commit | `d06ea35463758c54938c2dc97bda4846c64dbc10` | `results/linux-edr-comparison.json` |
| Review-29 base | `58f95076dadaaaa9b98fc5e635c1e6e0b2d22a36` | review 29 |
| Stale Mac checkout (host of this directory) | `68533dbf2efd3bf673f5295b2baa211dcf9a4a18` | 0 tracked modifications, 28 review dirs before this one |

| Check | Result |
|---|---|
| `pq-18/results/current-revision-review.sha256` | 131/131 OK |
| `pq-18/results/source-sha256.json`, paths relative to `research/` | 61/61 OK |
| 30 baseline PQ-16/17 pins | 30/30 OK |
| Review-29 list (204 entries) against `58f9507` | 204/204 OK (git archive of `research` and `.github`) |
| Review-29 list against HEAD | 21 entries changed, all expected (see below) |
| Review-29 three files, upstream and on Mac | Identical: REVIEW.md `57442868…`, pq18-reviewed.sha256 `2e0f49f3…`, reproduced-counts.txt `dc8180ba…` |
| `git diff d06ea35 HEAD` | No `.cjs` or workflow changes. Only docs, `current-revision-review.sha256` and the four Linux results files changed. Code and workflow at HEAD equal the Linux-tested commit. |
| Decision, assembler (`assembler*.cjs`, `plan-assembler.cjs`), journal-v3 reader, plan, proofs | Unchanged since `58f9507` |
| Collector `observe.cjs` | Changed as stated: +1 WeakMap `proved` and an exported `provedEnrollment`. The public observation shape is unchanged, and no extra RPC call is made. |
| Runtime imports | New and changed code imports only `node:` built-ins, sibling `./` modules and `../pq-01` dependencies. Nothing outside `research/` imports it. No listeners, `http` or `fetch`. |

The 21 entries changed since `58f9507`:
- Code: `observe.cjs`, `relay-ledger.cjs`, `relay-reconcile.cjs`, `relay-roots.cjs`, `relay-tests.cjs`, `edr-compare.cjs`.
- Workflow: `pq18-edr.yml`.
- Docs: ROADMAP-STATUS, ROADMAP, TESTNET-MVP, CLAUDE-NEXT-REVIEW, README, RELAY-LEDGER.
- Results: eight files.

New files: REVIEW29-RESPONSE.md, `relay-a3-tests.cjs`, `relay-enrollment.cjs`, `relay-restart.cjs`, and the results `linux-a3`, `linux-local-node`, `linux-runner` and `relay-a3-tests`.

New manifest: `pq18-reviewed.sha256` in this directory.
- 215 entries, paths relative to `research/pq-18`.
- File sha256 `cf207e32cd9530dc90a7fbbc48d6272dc9ce43a64be67b1812bb98273fd48f7a`.
- Contents: the 204 review-29 entries at HEAD, plus the 8 new files above, plus the 3 review-29 files.

Read: REVIEW29-RESPONSE.md, RELAY-LEDGER.md, ../TESTNET-MVP.md, CLAUDE-NEXT-REVIEW.md (it matches the request I received).

## 1. Execution, CI evidence and offline comparison

**Independent execution.**
- Environment: cloud workspace, linux x86_64, uid 0, Node v22.23.5. Disposable copy of the clone with an isolated `TMPDIR`.
- Package installs are unavailable. The workspace shell has no network, and the Mac VM (aarch64, Node v22.23.5) gets `npm 403`. Recorded once.
- Mac dependencies were not copied or linked.
- No locked native dependencies were available, so I ran only the 4 suites that need none.

| Suite | Checks | Failed | Skipped |
|---|---|---|---|
| exact-bytes | 26 | 0 | 0 |
| authority | 13 | 0 | 0 |
| plan | 54 | 0 | 0 |
| plan-crash | 27 | 0 | 0 |
| **Total** | **120** | **0** | **0** |

- **Not run.** The other 16 suites stop at `Cannot find module 'ethers'`. That includes local-node (29), relay (74) and relay-a3 (28).
- **EDR process groups.** I ran no independent EDR process groups. Repetitions are never counted as cases.
- **Side effects.** Only the platform/node fields of 4 result files in the disposable copy changed. The temp parent held no leftovers.

**Offline comparison.** I ran the script from CLAUDE-NEXT-REVIEW.md at the repository root. Every assertion passed and it printed `cc815bd91230d113170b01ed245360bdf5e8f88b860553de6084abcd0e163d33 17 other suites`. That establishes:
- `linux-relay.json` is byte-identical to `relay-tests.json` (`ed43f04a…`).
- `linux-a3.json` is byte-identical to `relay-a3-tests.json` (`1c8f84a8…`).
- `linux-local-node.json` (`00fc01e6…`) differs in bytes from the Mac `local-node-tests.json` (`9fad223d…`), as expected. After removing the variable `head` fields the checks, traces and matrix are deep-equal.
- `linux-runner.json` (`3098d21d…`) deep-equals `linux-edr-comparison.comparison`: linux x64, Node v22.14.0, Hardhat 2.30.0, 3 runs, 29/74/28.
- The recomputed digest equals both the CI digest and the Mac `edr-comparison.json` digest.
- The three process pairs are identical. The 17 other suite counts (660 total) match the committed results. CI total: 791 = 29 + 74 + 28 + 660.

**CI record (as reported, not attested).**
- Run 49461095332, job 152258063768, conclusion success.
- Artifact 16841219116 `pq18-disposable-evidence`, digest `sha256:2bd15a94…10ee`, expiring 2026-12-29.

**What is CI evidence and what is mine.**
- I could not download the artifact. The GitHub API needs repository credentials this session doesn't hold, and I didn't add them for a read-only review. So "the four files are byte-for-byte renamed copies of the artifact" rests on the author's verification.
- What I can confirm offline is the stronger internal fact: the two Linux files that should equal the Mac outputs do, byte for byte.
- None of this is independent execution.

## 2. Contract enrollment (`relay-a3-tests.cjs`, `relay-enrollment.cjs`, `relay-roots.cjs`)

**Constructor and bytecode.**
- `solc` (viaIR, optimizer 200, cancun) compiles `pq-05/SLH128sV5Study`, `pq-06/{ControlV6Study,TransferStudy,Adversaries}` (which supplies `LabToken`) and `pq-09/TransferRevokeStudy`.
- Normal creation transactions from Hardhat signer 0 deploy the verifier, the token and the account.
- The account constructor `(verifier, vh, keys[3], token, th)` receives three fresh SLH-DSA-SHA2-128s public keys from `@noble/post-quantum`.
- No `hardhat_setCode`, `setStorageAt` or `setNonce` is used in this driver. `evm_snapshot` and `evm_revert` are used for the rewind (see below).

**Storage layout, derived independently.** I read the sources myself; constants and immutables take no storage.
- `ControlV6Study`: `keys[3]` in slots 0–2, the `retired` mapping in 3, `epoch` 4, `controlNonce` 5, `pendingId` 6, `pendingConfig` 7, `readyAt` 8, `entered` 9.
- `TransferStudy`: `spendNonce` 10. `TransferRevokeStudy` adds no state.
- The driver gets the same indices from the solc `storageLayout` of the very build it deploys (`keys`+i, `offset===0` asserted). The ten proved slots are therefore {0,1,2,4,5,6,7,8,9,10}, and they match.
- Slot 3 (`retired`) is not proved; its entries live at `keccak(key,3)`. It changes only in `finalize`, together with `keys` and `epoch`, so it is covered indirectly.
- The immutables `verifier`, `codehash`, `profile`, `supportedToken` and `tokenCodehash` sit in the runtime code, which the proved account code hash pins.

**Account nonce.** The proof gives nonce `1` (EIP-161 contract start). The contract performs no CREATE, so it stays 1.

**Private digest (`enrollment()`).** It is `keccak256(abi.encode(...))` over:
- the domain `Phil.PQ18.ProvedSlots.v1`
- the account, the proved code hash and the proved nonce
- the ten slot indices in label order and their proved values
- the verifier, its code hash, the token, its code hash and the profile

Slot indices must be distinct. This matches the response's description.

What I could and could not compare:
- I could not recompute digest values. The results store only check names, the keys are random per run, and I could not execute.
- I independently confirmed the inputs: slot indices, value sources and ABI types. The driver also checks `provedEnrollment(observation) === accountAt(head).digest` on every inspection.
- In the collector, the verifier and token code hashes are proved separately. The profile is recomputed from the verifier address and code hash.
- In `reconcile`, the per-height `accountAt` proves only the account. It reuses the supplied verifier and token fields, which are constants in the digest.

**Two-of-three calls.**
- `invalidateNonce` and `revokeSpend` each run in their own `evm_snapshot` branch.
- The digest comes from the contract's own `invalidateDigest` / `revokeDigest` view, signed with SLH-DSA by keys 0 and 2 under contexts `Phil.PQ.Control.v2` / `Phil.PQ.SpendRevoke.v1`.
- On-chain verification goes through the deployed verifier (staticcall, 3,000,000 gas), with the receipt status 1 checked.
- `body()` verifies the transaction and receipt tries against the header roots and finds the tx. Only the expected nonce moves 0→1; the other nine values are unchanged.
- `reconcile` then returns `account_nonce_changed` (blocked, unknown, `executable:false`).
- `evm_revert` restores the baseline digest.
- Only the slot pair (0,2) is exercised. No other pairs, single-signature, duplicate-slot or wrong-context refusals here; those belong to A4.

**Rewind.** `evm_revert` is a debug chain reset, not a reorganization. It shows the proof returns to baseline, nothing about reorg handling.

**Driver versus dummy controls.**

| Driver | What it uses |
|---|---|
| `relay-a3-tests` | Real research bytecode, real constructor enrollment, real signed state changes |
| `relay-tests` (nonce-3 and nonce-zero labs) | Dummy `0x60006000fd` account plus `setStorageAt` and `setNonce` injection |

The two are kept apart, and the a3 driver never submits relay transactions to the account.

**Remaining trust.**
1. **Deployer and supplied description.** The same driver deploys the contracts and assembles `en`: addresses, code hashes, profile from `account.profile()`, and slots from its own compile. Every later proof is consistent with `en`, but nothing independent authenticates `en`. That is the bootstrap question.
2. **Layout.** Taken from the same solc output. My manual derivation agrees for this source, but a different compiler, a proxy or packed variables would need an independently pinned layout.
3. **Local headers.** All roots and proofs bottom out at one local EDR's headers (R29-6 unchanged).

## 3. Supervised restart (`relay-restart.cjs`, low-level ledger)

**Model.**
- `experiment()` runs in the test process, which is the witness and the sole parent.
- It creates a separate `phil-witness-*` temp directory and an ephemeral Ed25519 key pair in memory, and holds `count` in memory.
- Each `run(mode)` spawns a fresh `node relay-restart.cjs writer` child. These are distinct writer lifetimes.
- The child receives `{parent, public key PEM, mode, checkpoint}` on stdin; the reply pipe is stdout. No listener.

| Property | Observed |
|---|---|
| Signed checkpoints | `state={anchor,count,tip,previous}`, signed over `JSON.stringify` and written `wx` 0600, then fsync of the file and the directory. The writer verifies the signature with the PEM it was handed and takes its anchor from the checkpoint. |
| Stale advances | `advance(expected,previous,next)` requires `expected===count` and `previous===` the current signed tip. Tested: stale counter and stale predecessor both throw. |
| Exclusive writes | Checkpoint files use `wx`. The ledger keeps its exclusive `writer` file. `openLedger` now asserts a witness exists, so the no-witness path refuses before creation (R29-2 bypass closed). |
| Commit before advance | Mode `gap`: reserve → persist + commit `001` → SIGKILL inside `advance` before messaging. The disk is one record ahead and `count` stays 0. The next writer gets `mismatch` (blocked). Confirmed. |
| Witnessed reservation | Mode `commit`: reservation committed and advanced (count 1), then SIGKILL. The next writer reports `signature_incomplete`. Confirmed unresolved. |
| Rollback | Truncating `001` plus `commits` to 32 bytes gives `mismatch`. A whole-tree restore from the post-start backup gives `mismatch`. |
| Older checkpoint | Copying `checkpoint-0` over `checkpoint-1` makes `read()` throw on `count`. |
| Sticky locks | `retire()` renames `<relay>/writer` to `retained-N` in the witness directory. It is called only after `await run()` has seen the child's `close` (killed or exited). Retained locks and trees stay until `finally` removes the witness directory. Confirmed supervisor-only, after child exit. |

**Distinguishing the failure classes.**
- **Writer death.** Covered by `hold`, `gap` and `commit`. The witness survives; restart either inspects or blocks.
- **Witness death.** Not covered. `count` and the private key exist only in parent memory. After parent exit there is no witness, no counter and no key to continue with. The checkpoint files are verifiable only with the lost public key, which is itself never pinned anywhere durable.
- **Simultaneous rollback.** Only the ledger side is rolled back while the witness stays live. Rolling back both the ledger and the witness files is not detectable after a witness restart, and no witness restart path exists to test it.

**Remaining trust.**
- **Callback and bootstrap.**
  - The first checkpoint `advance(-1,null,tip)` signs whatever `tip` the a3 driver's in-memory callback witness had. It does not read the ledger header itself.
  - Each writer trusts whichever public key and checkpoint arrive on stdin. A forged bootstrap with a fresh key and a matching checkpoint would be accepted.
  - The writer never learns the live counter. Freshness relies on the parent sending `read()` of the current count.
- **Pipe.** Unauthenticated, and trusted as private between parent and child.
- **Witness key.** Ephemeral, in the same process as the test controller, same uid and same temp root. It is not a separate administrative domain, and the writer's uid could alter the witness directory.
- **Ambiguity.** "Disk ahead by one record chained to the witnessed tip" and "rolled back or forked" both surface as the same `mismatch`. Both block, but the operator cannot tell them apart.
- **Signing.** Signing across restart is not exercised. The restart writer only reserves. Because `record` returns signed bytes only after the witness advance, a commit-then-crash leaves signed bytes only on disk, never with the driver. That property is reasoned from `relay-lab`, not tested across processes.
- **Silent loss of an unwitnessed record.** The harness itself restores the backup after `gap`, and that restore is accepted because it matches the witness. This is the documented case where restoring both sides to the last matching checkpoint silently drops an unwitnessed record.

## 4. Floor, empty rows, cancellation, count-only suites

- **Nonzero floor (R29-7).** Closed. The reservation nonce is now `floor + distinct prior nonces`. Tested in `relay-tests`: nonce 0 is refused at floor 3 and nonce 3 is accepted.
- **Empty-row errors (R29-8).** `lowerRelayUnresolved` is `rows.length===0 || …`, so it fails closed. New consequence: in `decision.cjs` the `lowerRelayUnresolved` → `wait relay_predecessor_unresolved` check (line 38) comes before `pendingRelay unknown` → `blocked relay_conflict` (line 40). Every reconcile error (timeout, window, invalid evidence) now yields a wait instead of a block. Still non-executable, but the label suggests a transient predecessor rather than a refusal (R30-5).
- **Native cancellation (R29-9).** Unchanged. `local-node-preflight.cjs` is untouched, the signal reaches the adapter only, and native EDR requests can outlive the deadline.
- **Count-only comparison (R29-11).**
  - The 17 other suites are still compared by `passed` count only, and their result files are not in the uploaded artifact.
  - The a3 suite enters the normalized digest as check names only. Its digests and values are not compared across platforms.
- **Authority.** No result can authorize action:
  - Every `reconcile` result hard-codes `action:'blocked'`, `pendingRelay:'unknown'` and `executable:false`.
  - Restart writer results are hard-coded `blocked` / `executable:false`.
  - The decision layer yields only wait or blocked for these inputs. `review_revocation` needs `pendingRelay==='clear_local'`, which reconcile never produces.

## 5. Findings

| ID | Severity | Finding |
|---|---|---|
| R30-1 | High (evidence) | Independent EDR execution is still zero: 120 of 791 checks reproduced, CI and Mac only for the rest. The artifact digest was not independently verified. |
| R30-2 | High (design) | **Witness loss is unrecoverable.** The counter and key exist only in parent memory, and the public key is not durably pinned. No witness restart exists, so the "simultaneous rollback after witness restart" case is undefined. |
| R30-3 | High (trust) | **Bootstrap trust is unauthenticated.** The first checkpoint signs the caller's tip. Writers accept any key and checkpoint that arrive on stdin. `en` (addresses, code hashes, layout) is assembled by the deployer driver itself. |
| R30-4 | Medium | **`mismatch` conflates two cases:** disk ahead by one witnessed-chain record, and rollback or fork. Restoring both sides to the last matching checkpoint silently drops an unwitnessed record (the harness itself does this). |
| R30-5 | Medium (semantics) | **Errors now decide `wait`.** Any reconcile error decides `wait relay_predecessor_unresolved`, which takes precedence over `blocked relay_conflict`. Fail-closed but mislabelled; coverage loss should block. |
| R30-6 | Medium (coverage) | **`enrollment_changed` is untested and unreachable here.** The fixture refuses nonzero nonces at the anchor (`account_start_unknown`), and `propose`/`cancel`/`invalidate` all bump `controlNonce`, which is checked first. Only `finalize` (keys, epoch, `retired`, no nonce bump) could reach it. No positive path exists for an account with prior history. |
| R30-7 | Low | Only signer pair (0,2) is exercised. The rewind is `evm_revert`, not a reorg. The `retired` mapping is not proved (covered indirectly). |
| R30-8 | Low | When `height===start`, `current.enrollment` is not compared with `a.enrollment`. The baseline is re-proved against `a.enrollment`, so the impact is nil today. |
| R30-9 | Low (carry-over) | Native cancellation is absent (R29-9). Sticky locks have no production recovery (R29-10). Header trust is a single local node (R29-6). |
| R30-10 | Info | The 17 suites are compared by count only, and a3 by check names only. The workflow uploads only 4 files. |

**Closed since review 29:**
- R29-4 (partially): real constructor enrollment.
- R29-5: all ten slots plus the account nonce are proved at the anchor, head and intermediate heights.
- R29-7: the floor.
- R29-8: explicit flag, with the side effect R30-5.
- R29-2: the no-witness bypass is closed, and cross-process writer restart is tested.
- R29-3: the commit/witness window now blocks.

## 6. One bounded next A3 recommendation

**A3-next: independent bootstrap and witness loss, still non-executable.**

Within disposable EDR processes and test keys only:
1. **Pinned bootstrap record.**
   - Before the first ledger write, produce one bootstrap statement containing: chain and genesis, deployment tx hashes and receipts, account, verifier and token addresses with their proved code hashes, the layout hash, the enrollment digest, the witness public key, and anchor `count 0`.
   - The statement is signed by a second disposable key held by a separate process (the "enrollment authority" stand-in), not by the deployer driver or the witness.
   - Writers and a restarted witness must accept only keys and anchors that chain to this record. A forged bootstrap (wrong key, wrong digest, wrong layout) must refuse.
2. **Witness loss and restart.**
   - Persist the witness key reference and the counter in a separate directory owned by a separate process.
   - Kill the witness, not just the writer. Restart it from its own files plus the pinned bootstrap.
   - Required outcomes:
     - a clean restart matches and stays blocked
     - deleting or replacing the newest checkpoint gives `witness_rollback_suspected` (blocked)
     - losing the witness key or directory gives `witness_lost`, which is permanently blocked until an explicit, separately signed re-enrollment (not implemented here)
     - simultaneous rollback of the ledger and the witness gives blocked, with the residual stated if it cannot be detected
3. **Distinct reasons.** Split `mismatch` into `ledger_ahead_unwitnessed` and `ledger_rolled_back_or_forked`, preserving both trees. Make reconcile errors decide `blocked` (coverage unavailable) rather than `wait` (R30-5).
4. Exercise `enrollment_changed` with a real `propose` → `finalize` sequence after an anchor that admits the expected nonces, or state explicitly that such accounts stay refused.

**Exit criterion.** Every result stays `executable:false` and every decision stays wait or blocked. No signing integration, broadcast, bridge, public RPC, real key or lock reclamation. Report independent and CI counts separately.

## 7. Gates

- Adoption, execution and physical gates remain **open**.
- A2, A4–A6, F1, F2 and F02-06 remain open.
- Unknowns remain blocked.
- This review is not a production certification.
