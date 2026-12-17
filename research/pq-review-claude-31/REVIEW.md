# Review 31 — pinned startup, witness loss and negative coverage

- **Reviewer:** Claude. Review only: no code changes, no commits, no pushes.
- **Date:** 2026-12-16 (UTC).
- **Scope:** PQ-18 pinned startup (`relay-bootstrap.cjs`), witness restart and loss, directional ledger mismatch, and negative relay coverage in `decide`.
- **Traffic:** only disposable local processes, temporary files and test keys. No wallet access, external RPC, public deployment, migration or execution bridge.

## 0. Identity, integrity, isolation

| Item | Value | Source |
|---|---|---|
| Remote `research/pq18-recovery-progress` | `dcd2fe4aedbc7ec07dc91fda2e194be8886c6374` | `git ls-remote` (cloud) |
| Fresh disposable clone HEAD | `dcd2fe4aedbc7ec07dc91fda2e194be8886c6374` | `git rev-parse HEAD` |
| Linux-tested commit | `3fe5171c0eb1efd98cfbc6dd2d652085b4ebcd7a` | `results/linux-edr-comparison.json` |
| Review-30 base | `32fdb93aba0991cb576f9ba3ddd9634a5c82db45` | review 30 |
| Stale Mac checkout (host of this directory) | `68533dbf2efd3bf673f5295b2baa211dcf9a4a18` | 0 tracked modifications, 29 review dirs before this one |

| Check | Result |
|---|---|
| `pq-18/results/current-revision-review.sha256` | 133/133 OK |
| `pq-18/results/source-sha256.json`, paths relative to `research/` | 62/62 OK |
| 30 baseline PQ-16/17 pins | 30/30 OK |
| Review-30 list (215 entries) against `32fdb93` | 215/215 OK (git archive of `research` and `.github`) |
| Review-30 list against HEAD | 26 entries changed (code, workflow, docs, results). The new files are `relay-bootstrap.cjs`, REVIEW30-RESPONSE.md and the three review-30 files. |
| Review-30 three files, upstream and on Mac | Identical: REVIEW.md `6c892ec5…`, pq18-reviewed.sha256 `cf207e32…`, reproduced-counts.txt `fb83f53d…` |
| `git diff 3fe5171 HEAD` | No `.cjs`, `.sol` or workflow changes. Only docs, `current-revision-review.sha256` and the Linux results changed. Code and workflow at HEAD equal the Linux-tested commit. |
| Collector `observe.cjs`, assembler (`assembler*.cjs`, `plan-assembler.cjs`), journal-v3 reader, plan, proofs, PQ-16/17 baseline | Unchanged since `32fdb93`. `observe.cjs` hash `7f0e7bfe…` is identical to review 30. |
| `decision.cjs` | +3 lines: a negative `relayCoverageUnavailable` check placed first. Nothing else changed. |
| Assembler or collector calling `reconcile` | None |
| Runtime imports | `relay-bootstrap.cjs` uses only `node:` built-ins. No listeners. Nothing outside `research/` imports PQ-18. |

New manifest: `pq18-reviewed.sha256` in this directory.
- 220 entries, paths relative to `research/pq-18`.
- File sha256 `e081b6d406d6c4ed8f56fcc104adc578dbe0ebb7ebe0f620262ec725948ebc96`.
- Contents: the 215 review-30 entries recomputed at HEAD, plus REVIEW30-RESPONSE.md, `relay-bootstrap.cjs` and the three review-30 files.

Read: REVIEW30-RESPONSE.md, RELAY-LEDGER.md, ../TESTNET-MVP.md, CLAUDE-NEXT-REVIEW.md.

## 1. Execution, CI evidence, artifact integrity

**Native install.** Unavailable on both permitted hosts. Recorded once.
- Cloud workspace (x86_64, uid 0, Node v22.23.5): no network, no npm cache (`~/.npm/_cacache` absent).
- Mac VM (aarch64, Node v22.24.0): npm registry 403, no npm cache.
- `npm ci --offline` is therefore impossible. No platform dependencies were copied or linked.

**Independent execution: 20 suites attempted in a disposable copy with an isolated `TMPDIR`.**

| Suite | Checks | Failed | Skipped | Ordered identities vs committed |
|---|---|---|---|---|
| exact-bytes | 26 | 0 | 0 | equal |
| authority | 13 | 0 | 0 | equal |
| plan | 54 | 0 | 0 | equal |
| plan-crash | 27 | 0 | 0 | equal |
| **Total** | **120** | **0** | **0** | |

- The other 16 suites stop at `Cannot find module 'ethers'`. That includes local-node (29), relay (76) and relay-a3 (41).
- EDR process groups run independently: 0. Repetitions are never counted as cases.
- Only the platform fields of the 4 result files in the disposable copy changed. The temp directory held no leftovers.

**Independent probe** (`claude31-bootstrap-probe.cjs`, output `claude31-bootstrap-probe.json`, 12/12 as predicted).
- Node built-ins only. It runs the repository's own `relay-bootstrap.cjs` roles against synthetic anchor and deployment data in an isolated `TMPDIR`. No chain is involved.
- It removed only its own `phil-witness-*` directories, name-checked inside the isolated parent, which ended empty.
- File sha256: probe `f496b330…`, output `914eb5d7…`.

**Offline comparison.** I ran the script from CLAUDE-NEXT-REVIEW.md at the repository root. Every assertion passed and it printed `625f42935186bd908d09345d0d2e1cf1b7913d6c2de8675b8425e1b3c01232a7 17 other suites`.

The four direct JSON files:

| Linux file | Maps to | Result |
|---|---|---|
| `linux-relay` (`c80b8786…`) | `relay-tests` | byte-identical |
| `linux-a3` (`9b011c50…`) | `relay-a3-tests` | byte-identical |
| `linux-local-node` (`2fa568e9…`) | `local-node-tests` (`e06ac3ee…`) | Bytes differ, as expected. Deep-equal after removing the variable `head` fields. |
| `linux-runner` (`ac928c54…`) | `runner-comparison` | That file is not committed (CI writes it). `linux-runner` deep-equals `linux-edr-comparison.comparison`: linux x64, Node v22.14.0, Hardhat 2.30.0, 3 runs, 29/76/41. |

The Mac `edr-comparison.json` (darwin arm64) carries the same normalized digest.

**Totals.**
- 17 other suites with 660 checks. Every committed result has `checks.length===passed` and no skips.
- CI total: 806 = 29 + 76 + 41 + 660.

**Ordered identities.**
- The workflow now compares each suite's ordered `checks` with the committed list and requires no skips.
- I can confirm that offline only for the 4 suites I ran. For the other 16 I have the committed lists, not CI's re-run lists.
- `relay-a3-tests` has 41 checks but only 40 distinct names. `account_nonce_changed` appears at positions 17 and 20, for the control and spend cases. That's harmless for counting, but ordered-identity comparison cannot tell those two apart.

**Separation of evidence.**

| Evidence | Status |
|---|---|
| Project CI | Run 49579746042, job 152667544425, conclusion success. As reported. |
| Artifact integrity | Artifact 16899253572 `pq18-disposable-evidence`, `sha256:41df4bb3…b623`, expiring 2026-12-29. The author reports that the downloaded archive matched GitHub's metadata. I did not download it (it needs repository credentials), so it is not independently verified. |
| Independent execution | 120 checks plus the 12-case probe |

## 2. Pinned startup (`relay-bootstrap.cjs`, `relay-a3-tests.cjs`)

**Creation to startup.**
1. **`create`.** The witness role creates an Ed25519 key in an empty `phil-witness-*` directory directly under `os.tmpdir()`, as `lab-key` 0600. It returns only the public key.
2. **`authority`.**
   - A one-shot `spawnSync` process generates its own Ed25519 key.
   - It signs `{domain 'Phil.PQ18.DisposableBootstrap.v1', slots, account/verifier/token {address, codeHash, tx, receipt}, layoutHash, key, anchor, count 0, tip}`.
   - It returns `{record, pin:{authority public key, id: sha256(record)}}`. The private key dies with the process.
3. **`enroll`.** The supervisor re-validates `startup(record,pin)`, checks that the anchor and key match, then asks the witness to `initialize` (checkpoint-0).
4. **Ledger creation.** In `relay-a3-tests` the ledger is created only afterwards. Its in-process witness asserts that record-zero's tip equals the authority-signed tip, so "first write" is bound to the statement.
5. **Writers.** They receive the pin in `PHIL_TEST_PIN`, the high-water digest in `PHIL_TEST_HIGH_WATER`, and the record and checkpoint on stdin.

**Record-zero derivation.** I validated this independently. `relay-ledger.cjs` writes `000` as `JSON.stringify({seq:0,previous:null,data:anchor})+'\n'` and commits its sha256 (lines 184–186). The bootstrap computes `digest({seq:0,previous:null,data:anchor})` with the identical encoding. Probe P1 confirms equality. Because the binding depends on JSON key order, it holds as long as the same anchor object is used.

**Enrollment and deployment bindings.**
- `startup` checks:
  - domain, chain 31337 and count 0
  - tip = record-zero digest
  - `layoutHash === digest(slots)`
  - account address = anchor account
  - for each deployment: `receipt.contractAddress === address`, `status 0x1`, `transactionHash === tx`, and a well-formed code hash
- The enrollment digest is bound through the anchor.
- In the a3 driver, `creation()` additionally checks the receipt against `eth_getTransactionReceipt`, the block hash, and the transaction's position in the block.

These are internally consistent bindings, not independent ones:
- `layoutHash` is derived from the signed slots inside the same statement (probe P2), so it adds no independent pin.
- Nothing in `startup` ties a deployment code hash to the proved account code hash or to the enrollment digest. That tie exists only in the driver.
- The authority signs whatever evidence it is handed, including fabricated deployments (probe P3).

**Remaining trust.**

| Party | What is trusted |
|---|---|
| Authority | That the driver handed it true evidence. It reconstructs nothing, and it is one-shot: after exit there is no re-signing and no re-enrollment. |
| Supervisor | First contact (it receives the pin from the authority call it launched), the launch environment, and in-memory custody of the pin, record, latest acknowledgement (`expected`) and the loss latch. |
| Keys | The witness private key is a plaintext file in the same uid's temp directory as the checkpoints, so key and history share one failure and tamper domain. The authority key is ephemeral. Both are classical test keys, distinct from Phil's SLH approvals. |
| Files | Checks are `lstat` regular file, `nlink===1` (probe P7: an extra hard link blocks), size ≤16384, no group or other mode bits, canonical JSON bytes, exclusive `wx` create with file and directory fsync. None of this resists the same uid. |
| Pipe and environment | Both come from the one supervisor. The "separate channel" for pin and high-water is separation inside one trusted parent, not an independent source. The witness role authenticates no caller: any same-uid process with the public pin and record can advance it (probe P4a). |

**Witness SIGKILL boundaries.**
- The project's `kill` mode makes the witness read and verify the full history, write its reply, then SIGKILL itself. That covers death after a read at counts 0 and 1, and fresh processes recover the same receipt.
- Death between persisting `checkpoint-(n+1)` and acknowledging it is not tested by the project. My probe (P4) shows the result: the directory holds count+3 entries, `expected` is still n, and every later request returns `witness_rollback_suspected`, permanently. That fails closed, but a forward, unacknowledged witness advance is labelled as a rollback.
- In the full writer flow, this crash would leave ledger, witness and supervisor all disagreeing. Untested.
- Power loss during flush is not simulated, as the response states.

**Counter continuity and acknowledgement.**
- Each request re-verifies checkpoints 0..count:
  - signature under the pinned witness key
  - bootstrap id and anchor
  - `count===i`
  - `previous` chain
  - directory size exactly count+2
  - newest digest equals the supervisor's `expected.hash`
- `advance` requires `change.count===state.count` and `change.previous===state.tip`, a distinct `next`, and count < 64. The supervisor then checks the result.
- Acknowledgement is monotonic within one supervisor lifetime.

**Disappearing directories.**
- A missing directory, or one whose path doesn't resolve to itself, gives `witness_lost`. The project tests this with the non-latching `probe`.
- A directory restored from an older copy gives `witness_rollback_suspected` because of the supervisor receipt. That only works while the supervisor survives.

**Stale or substituted records.**
- An older authentic checkpoint copied over the newest, a missing newest checkpoint, and an old receipt replayed to a writer through the stdin checkpoint all block.
- Under a new authority pin, old checkpoints refuse on the bootstrap id (probe P6b). The label is again `witness_rollback_suspected`, not a bootstrap mismatch.

**Key-loss latch.**
- `lost` is a closure variable in the supervisor. Once set by a real request, every later request throws even if `lab-key` reappears (project test, probe P5b).
- The latch is not durable. A fresh supervisor holding the same pin and receipt reads the restored key normally (P5c).

**Key loss versus loss of the complete supervisor.**
- **Key loss.** The supervisor survives and knows it lost something. It latches `witness_lost`, a state that can only block, with no re-enrollment route.
- **Supervisor loss.** The pin, record, `expected` and the latch all vanish. The witness directory (key plus checkpoints) and the ledger remain, but nothing can validate them, because the authority key is gone and the pin was never stored outside memory.
- A newcomer can run a new authority over the same witness key (P6a) or start entirely fresh. The old history then cannot be validated, and nothing records that this account was already enrolled. The design does not distinguish "never enrolled" from "enrolled, supervisor lost". That is the remaining rollback and replay surface.

## 3. Directional mismatch, evidence retention, teardown

**Direction.** `openLedger` now passes `(anchor, tip, events.length, previous commit)` to `witness.check`.

| Ledger state | Reason |
|---|---|
| Same count and tip | accept |
| Exactly one more record whose predecessor is the witnessed tip | `ledger_ahead_unwitnessed` |
| Anything else | `ledger_rolled_back_or_forked` |

- The "anything else" bucket includes "ahead by two or more", which the protocol can't produce without a lost acknowledgement.
- The ledger chain itself is fully re-verified before `check`. A torn or malformed ledger can throw before classification, which surfaces as a non-zero writer exit, as the response says.

**Evidence retention.**
- The writer only reads and returns a reason. It changes nothing in either direction.
- The supervisor's `retire()` moves only the writer lock, into the witness root as `retained-N`. Whole trees used for fixture resets are renamed aside (`retained-tree-N`), not deleted, until the test's `finally`.

**Residual.**
- In the `gap` case, the commit lands and the witness stays at count 0, giving `ledger_ahead_unwitnessed`. The harness then restores the ledger from the post-start backup, which matches the witness, and the next writer proceeds. So the unacknowledged reservation disappears without trace when both histories return to the last acknowledged state. The project does this itself as a fixture reset.
- That is safe only because reservation precedes signing, and `record` returns signed bytes only after an acknowledged advance. That ordering is reasoned from `relay-lab`. The restart writer never signs, so it is not tested across processes.
- If the supervisor is lost as well, nothing distinguishes the reset from a legitimate state.

**Teardown.**
- `run()` awaits the child's `close` event before returning.
- `retire()` and the tree renames are called only after `run()` has returned `killed` or a reason. `finally` kills the child only if it is still running.
- The witness role's own `kill` uses `spawnSync` and asserts `SIGKILL`.
- No runtime reclamation exists. Locks are moved only by the disposable supervisor after a confirmed exit, and only inside its own temp roots.

## 4. Decision inputs and coverage

**Empty-row transport.** `reconcile` results now carry `relayCoverageUnavailable: rows.length===0`. `decide` checks it first: any value other than `undefined` or `false` gives `blocked relay_coverage_unavailable`, before observation validation. The relay tests pass the field through the single disposable call site:
- `coverage failure blocks before predecessor wait`
- `read failure blocks before relay conflict`

Both trace as blocked and are asserted `!releaseEligible`.

**Residual.** The field is opt-in. A caller that omits it (`undefined`) falls through to `lowerRelayUnresolved`, which gives `wait`. Only one call site transports it, and the assembler does not call `reconcile`.

**Same-height enrollment equality.** `if(height===start) assert.equal(current.enrollment,a.enrollment)`. This closes R30-8.

**Supported predecessor waits.** A covered but unresolved predecessor still waits (`complete synthetic intents reach predecessor wait`). Both waits use synthetic intents. The trace labelled `orphan with full synthetic intents stays blocked` actually records action `wait` / `relay_predecessor_unresolved`; the label doesn't match the outcome.

**Nonzero starting history.** `account_start_unknown` is code-only (`relay-reconcile.cjs` line 88). No test or result exercises it. There is no `propose` or `finalize` rotation coverage, and `enrollment_changed` and `relay_gap` do not occur in any results.

**No positive decision.**
- Every `reconcile` result is `action:'blocked'`, `pendingRelay:'unknown'`, `executable:false`.
- Every writer and witness reply is hard-coded `blocked` / `executable:false`.
- Every `decide` output fixes `executable:false`.
- `releaseEligible:true` exists only on the existing `authorization_invalid_at_H` planning path, which this revision did not change.
- On the relay paths exercised here, the outcomes are only wait or blocked, and no relay input can produce `review_revocation`.

## 5. Findings

| ID | Severity | Finding |
|---|---|---|
| R31-1 | High (evidence) | Independent EDR execution is still zero: 120 of 806 checks, plus a 12-case non-EDR probe of the bootstrap roles. The artifact digest is not independently verified. |
| R31-2 | High (design) | **Supervisor loss is unrecoverable and indistinguishable from fresh enrollment.** The pin, record, acknowledgement and latch live only in supervisor memory. The authority key is discarded. A newcomer can re-enroll the same witness key or start over, and nothing records the prior enrollment. |
| R31-3 | High (trust) | **The witness authenticates no caller.** Any same-uid process holding the public pin and record can advance it (P4a). Its key sits beside its history in one temp domain. The authority signs unverified, driver-supplied evidence (P3). |
| R31-4 | Medium | **Death between persist and acknowledgement is untested** by the project. The probe shows it blocks permanently as `witness_rollback_suspected`, mislabelling a forward state. The combined writer-plus-witness crash is untested. |
| R31-5 | Medium | **The unwitnessed-reservation residual remains.** Returning both histories to the last acknowledged state erases an unacknowledged record silently, and the harness does this itself. Safety rests on the order "reserve, then sign after acknowledgement", which is never tested across processes. |
| R31-6 | Medium | **The key-loss latch is not durable** (P5c). It holds only for one supervisor lifetime. |
| R31-7 | Low | `relayCoverageUnavailable` is opt-in: an omitted value falls through to `wait`. Only one call site transports it. |
| R31-8 | Low | **Label precision.** Several distinct states share a reason: `ledger_rolled_back_or_forked` (includes ahead-by-two), `witness_rollback_suspected` (includes forward and bootstrap mismatch), duplicate a3 check names, and the orphan trace labelled "blocked" that records `wait`. |
| R31-9 | Low (coverage) | `account_start_unknown`, rotation (`propose`/`finalize`), `enrollment_changed` and `relay_gap` are not exercised. `layoutHash` is self-derived. Deployment code hashes are not tied to the proved account in `startup`. |
| R31-10 | Low (carry-over) | Native cancellation absent. Sticky locks have no production recovery. Header trust is a single local node. Only signer pair (0,2) is tested. Rewind uses `evm_revert`. |

**Closed since review 30:**
- R30-3 (partially): a separate signed startup record, writers pinned.
- R30-4: directional reasons with evidence retained.
- R30-5: coverage loss blocks.
- R30-8: same-height equality.
- R30-10 (partially): CI now compares ordered identities.
- R30-2 is narrowed: the witness now survives its own death and latches key loss, but supervisor loss is not covered.

## 6. One bounded next A3 recommendation

**A3-next: preserve authority and uncertainty across supervisor loss, still non-executable.**

Within disposable local processes, temporary files and test keys only:
1. **Retained trust anchor.**
   - Write the authority pin and statement digest once, before record zero, into a third directory owned by a separate "anchor custodian" process. It must not be the supervisor, the witness or the writer.
   - The custodian has its own disposable key and an append-only, counter-signed log of `{event, witness count, checkpoint digest}`.
   - Every witness acknowledgement is co-recorded there before the supervisor treats it as acknowledged.
2. **Kill the whole family.** SIGKILL the supervisor, witness and writer together at each boundary:
   - after record zero
   - after the witness persists but before acknowledgement
   - after acknowledgement but before the custodian log
   - after the custodian log

   A brand-new supervisor that knows only the custodian's public key and directory path must reconstruct the pin and latest acknowledgement, then return one of these outcomes:
   - `resume_blocked`: consistent; still blocked and non-executable
   - `uncertain_forward`: an extra witness or ledger record that the custodian has not acknowledged
   - `rollback_suspected`: the custodian is ahead of the witness or ledger
   - `prior_enrollment_exists`: a fresh authority statement for an account the custodian already holds

   It must never silently accept or re-enroll.
3. **Durable loss.** Make `witness_lost` durable by recording it in the custodian log, so a later supervisor still refuses after the key reappears.
4. **Labels.** Give forward witness states and bootstrap mismatches their own reasons. Make `relayCoverageUnavailable` mandatory wherever `pendingRelay` is supplied.

**Exit criterion.** Every result stays `executable:false` and every decision stays wait or blocked. No signing integration, submission, lock reclamation, re-enrollment route, wallet access, external RPC or bridge. Report independent and CI counts separately, and state power-loss and physical custody as still open.

## 7. Gates

- Adoption, execution and physical gates remain **open**.
- A2–A6, F1, F2, F02-06, provider trust, physically separate custody and power-loss validation remain open.
- Unknowns remain blocked.
- This review is not a production certification.
