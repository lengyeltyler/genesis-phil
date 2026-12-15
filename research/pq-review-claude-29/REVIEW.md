# Review 29 — evidence from nonce zero

Reviewer: Claude (independent review; review only, no code changes, no commits, no pushes)
Date: 2026-12-14 (UTC)
Scope: PQ-18 disconnected recovery, relay roots and the nonce-zero relay lab. Only disposable in-process EDR test-driver traffic is in scope. No public RPC, real wallet, deployment, signing integration or transaction bridge was used.

## 0. Identity and integrity

| Item | Value | Source |
|---|---|---|
| Remote `research/pq18-recovery-progress` | `58f95076dadaaaa9b98fc5e635c1e6e0b2d22a36` | `git ls-remote` (cloud) |
| Fresh disposable clone HEAD | `58f95076dadaaaa9b98fc5e635c1e6e0b2d22a36` | `git rev-parse HEAD` (cloud clone) |
| Linux-tested commit | `162be2e7fa38fbf30892061ce566edccdadacbe5` | `results/linux-edr-comparison.json` |
| Previous review base | `9dc84bfb2f350af067a8af37b748786aa9229d58` | review 28 |
| Stale Mac copy (this directory's host) | `68533dbf2efd3bf673f5295b2baa211dcf9a4a18`, 0 tracked modifications | `git status` (VM) |

| Check | Result |
|---|---|
| `pq-18/results/current-revision-review.sha256` | 118/118 OK |
| `research/results/source-sha256.json` | 58/58 OK |
| 30 baseline pins | 30/30 OK |
| Review-28 list (194 entries) against 9dc84bf | 194/194 OK. 193 came from the `research/` archive; the workflow was checked with `git show 9dc84bf:.github/workflows/pq18-edr.yml`, sha `0904cfdc…`. |
| Review-28 list against HEAD | 18 entries changed, all expected: workflow, ROADMAP-STATUS, ROADMAP, TESTNET-MVP, CLAUDE-NEXT-REVIEW, README, RELAY-LEDGER, edr-compare, local-node-preflight, relay-ledger, relay-reconcile, relay-tests, and six results files. |
| Review-28 five files upstream | Identical to recorded hashes (REVIEW.md `ce322d00…`, claude28-edr-unavailable.txt `680bc214…`, claude28-relay-probe.cjs `5ab7f586…`, pq18-reviewed.sha256 `d27dc432…`, reproduced-counts.txt `c2372829…`) |
| Reviews 22–28 originals on the Mac (62 files) | Aggregate `1e785f1694f0fb6b823a950b64c0fa3999a10be13ef7c7f64996e2b63ea3ac71`, identical to the clone. Preserved. |
| `git diff 162be2e HEAD` | No `.cjs` or workflow changes. Only docs, `results/linux-edr-comparison.json`, `results/linux-relay.json`, `results/current-revision-review.sha256` and REVIEW28-RESPONSE.md changed. |
| Runtime imports outside `research/` | None |
| Collector, decision, assembler, frozen journal-v3 reader, plan, proofs | Unchanged since 9dc84bf |

New manifest: `pq18-reviewed.sha256` in this directory. It has 204 entries, paths relative to `research/pq-18`, and file sha256 `2e0f49f3abaa4f2ac1e71ffb28feb5af9453f8e86cd700e0664288a78bb0f7c1`. It contains the review-28 entries recomputed at HEAD, plus REVIEW28-RESPONSE.md, relay-lab.cjs, relay-roots.cjs, the two linux results and the five review-28 files.

Documents read: REVIEW28-RESPONSE.md, RELAY-LEDGER.md, ../TESTNET-MVP.md.

## 1. CI evidence versus independent execution

**Code and workflow parity.** HEAD carries the same code and workflow as 162be2e, so the Linux run tested this checkout's code.

**Offline checks on `results/linux-edr-comparison.json`:**
- Run 49371625518, job 151945696327.
- Platform: linux x64, Node v22.14.0, Hardhat 2.30.0.
- Three process pairs, all identical.
- Counts: local 29, relay 72, 17 other suites, 761 total. Conclusion: success.
- `normalizedSha256 addefa6e0e7e6f332c7815c01735565567589890f702a82bb2af8d3d0b7f1cf9`.

**Mac comparison.** `results/edr-comparison.json` (darwin arm64) has the same normalized digest.

**Recomputation.** The supplied offline script follows `edr-compare.cjs` normalization and printed `addefa6e…f1cf9 17 other suites`. The Linux and Mac digests agree, every process pair agrees, and all 17 suite counts match the committed result files.

**`results/linux-relay.json`.** Deep-equal to `relay-tests.json`: 72 checks, 48 traces. These Linux relay results were reconstructed from sanitized `EDR_CHECK`/`EDR_TRACE`/`EDR_SCOPE` log lines, not from an uploaded artifact.

**What this establishes:**
- CI evidence is internally consistent and matches the Mac. I cannot attest the runner, the log integrity, or that the job ran this tree beyond the commit ID recorded in the file.
- The workflow's "other suites" step reruns each suite and compares only its `passed` count. That catches count drift, not content drift.
- Independent execution (mine) amounts to 120 non-EDR checks (§5). I made no independent EDR execution: package downloads are unavailable in both of my environments. That is recorded once in `reproduced-counts.txt`.

## 2. Roots, proofs, provenance, signal

| Area | Verdict | Notes (`relay-roots.cjs`, `relay-reconcile.cjs`) |
|---|---|---|
| Header field order | Correct | Order: parentHash … baseFeePerGas (EIP-1559), withdrawalsRoot (4895), blobGasUsed, excessBlobGas (4844), parentBeaconBlockRoot (4788), requestsHash (7685). Numeric fields use minimal RLP, with 0 as `0x`. A missing field refuses. |
| Transaction serialization | Correct for the accepted form | Accepts type-2 only, with an empty accessList and an address `to`. The signed tx is rebuilt from provider fields, then hash and recovered sender are checked. Other types and contract creation refuse. |
| Receipt and trie encoding | Correct | Keys are `RLP(index)`, with index 0 as `0x80`. Receipt is `0x02‖RLP([status,cumGas,bloom,logs])`. Both tries are unhashed and compared with header `transactionsRoot`/`receiptsRoot`. Substitution is detected (tests: `changed canonical receipt`, `…receiptsRoot`, `…transactionsRoot`). |
| Head and anchor state roots | Present | `base.stateRoot===a.root`. When `height!==start`, the end header is checked against the current block. Final check is `endRoot===current.root`. |
| Proof coverage | Partial | `accountAt` checks the eth_getProof codehash and the controlNonce and spendNonce slots at base, each scanned block, and head. It does not check the other enrollment slots (keys, epoch, pending) or the account nonce and balance between anchor and head. |
| Receipt provenance | Improved | `verifiedReceipt` is a single-use WeakMap review bound to reader and ledger tip. A caller-supplied receipt refuses. A `receiptEvent` is set only when `observation.inclusion.receipt` matches. |
| Unsupported forms | Refuse | Non-zero baseline gives `account_start_unknown`. A trailing reservation gives `signature_incomplete`. |
| Root of trust | Local head header | Every root is checked against headers served by the same local EDR. Nothing anchors the head to an independent source. This is acceptable for the lab but is not evidence of chain state. |
| Signal forwarding | Adapter only | `local-node-preflight.cjs restricted(method,params,signal)` calls `throwIfAborted` before and after the call. relay-tests wraps send as `(m,args,signal)=>{signals++; return send(m,...args)}`. Tests confirm the adapter receives the signal and that an already-aborted request is never dispatched. |
| Native cancellation | Still open | Native EDR never receives the signal, so an in-flight native call cannot be cancelled. Abort only takes effect at the boundaries. Limit unchanged from R28-2. |

## 3. Relay-lab closure (`relay-lab.cjs`) versus nonce-3 controls

I reviewed these separately. The low-level nonce-3 controls (review 28, `openLedger` with a supplied header) remain in place. The lab is a new wrapper.

**Trace (`freshRelay`):**
1. **Key.** A random key is held in a closure. It is disposable and never persisted.
2. **Witness.** In-memory and frozen: `check(header,actual)` and `advance(prev,next)`.
3. **`start`.** Requires all of:
   - floor 0
   - balance `0x64`
   - dummy revert codehash `keccak(0x60006000fd)`
   - state nonce 0
   - nothing pending or entered
4. **`prepare`.**
   - `reserve()` writes an unsigned type-2 `reservation` event.
   - The event's nonce is the count of distinct prior nonces.
   - The commit is followed by `witness.advance`.
   - The tx is then signed and `record`ed as an attempt, and `{hash,raw}` is returned.
   - The test driver submits it. The lab does not broadcast.
5. **Snapshot rule.** A reservation must be followed by a matching attempt. A trailing reservation gives `signature_incomplete` on reconcile.
6. **`reopen`.** Asserts there is no trailing reservation and re-checks the witness. The witness exists only inside this closure.

**Failure paths (`relay-tests.cjs` lab section, about lines 222–330):**

| Case | Observed handling |
|---|---|
| Clean close/reopen after four consumptions | `all four relay consumptions verified across reopen`. Target is 4 and the result is `target_unrecorded`. |
| Abandoned lock | Changed header leads to refusal on reopen, then EEXIST. The lock is sticky by design (R28-5), and teardown is test-only. |
| Torn record 009 | `prepare` rejects and no 010 is written. |
| Failure after reservation (injected reservation write) | Lock left behind, no signed bytes. |
| Failure after signing (second `freshRelay`, signed-record write fails) | Reservation in 001, no 002, lock left behind. The signed bytes existed only in memory and were not returned. |
| Coordinated truncation (unlink 007/008, commits truncated to 7×32) | Refused by the witness. |
| Whole-tree restoration from a backup taken after start | Refused by the witness. |
| Changed starting header (floor `'1'`) | Refused. |

**Where the remembered tip expires:**
- **Process exit.** The witness is a closure variable with no import, export or persistence. After restart, nothing remembers the tip, so whole-tree rollback becomes undetectable again. The lab's protection is therefore single-process only. No independent restart of the lab is tested: the only cross-process evidence is the low-level child reopen with a supplied header.
- **Bypass.** The exported low-level `openLedger` without a witness still accepts a supplied header. Any caller that skips `freshRelay` gets no rollback protection.
- **Crash window.** Between the ledger commit and `witness.advance`, disk is one record ahead of the witness. Today this cannot be observed across processes because the witness dies anyway. With a durable witness it becomes a real ambiguity, and it must resolve to blocked.

**What an external witness must guarantee:**
1. Monotonic and persistent state, held in a separate administrative or failure domain from the ledger directory, so that a whole-tree restore cannot roll it back.
2. Authenticated statements: an independent key or hardware counter, so the ledger host cannot forge them.
3. Binding to the ledger identity (anchor: relay, chain, genesis, enrollment sha, root) and to `(seq, tip hash)`.
4. Atomic compare-and-swap advance (`prev → next`). Forks and concurrent writers fail.
5. Fail closed when unavailable. No replay of old statements. Freshness bound or counter.
6. A defined two-phase order for the commit/witness window. Either the witness is advanced to "intent seq n+1" before commit, or on reopen "disk = witness+1" is treated as ambiguous and blocked, never accepted silently.
7. Attestation of a single writer epoch or key custody, so that two hosts cannot each hold a valid witness.

## 4. Consumptions, drift, decisions, authority

- **Four consecutive consumptions.** Nonces 0–3 are each reserved, signed, recorded, submitted by the driver, mined and then verified against roots and proofs. Reconcile after reopen reports target 4 and `target_unrecorded`, and the decision is `relay_conflict` ("whole history still blocks").
- **Control and spend drift.** Injected through `hardhat_setStorageAt` on the two nonce slots, which gives `account_nonce_changed`. This is debug-storage injection, not a contract transition.
- **Orphan wait.** `orphaned lower attempt becomes pending again` gives decision `relay_predecessor_unresolved` (wait). `decision.cjs` has no dedicated orphan rule; this comes from `lowerRelayUnresolved` at line 38.
- **Synthetic intent decisions.** The relevant rules in `decision.cjs`:
  - line 38: `lowerRelayUnresolved` → wait
  - line 40: `pendingRelay` unknown/busy → blocked `relay_conflict`
  - line 43: `relay_replacement_unsupported`

  All outcomes are wait or blocked.
- **No result can authorize action.**
  - `result()` hard-codes blocked status, unknown pending, and `executable:false`.
  - The decision layer only emits wait or blocked.
  - Reconcile always returns pending `'unknown'`, which line 40 blocks.
  - No path produces an executable or ready outcome.
- **Classification of evidence:**

| Kind | What it is |
|---|---|
| Injected responses | Provider-response tampering in relay-tests (changed receipt or roots, caller receipt), plus `hardhat_setStorageAt` drift and write-failure injection. |
| Simulated enrollment | `hardhat_setCode` dummy revert account (`0x60006000fd`), `setStorageAt` slots, `hardhat_setNonce`, and a funded balance. No real wallet contract, no on-chain key registration, no authenticated enrollment. The `enrollment` anchor field is the sha of a supplied JSON, not a proof. |
| Fabricated ready flow | `assembler-flow` (14 checks) assembles a ready flow from fabricated inputs. Not run here because it needs `ethers`. |

## 5. Execution in this review

- **Environment.** Cloud workspace, linux x64, uid 0, Node v22.23.5. Disposable copy of the clone, isolated `TMPDIR`.
- **Package downloads.** Unavailable: the cloud bash network is off and the VM gets npm 403. Recorded once. Mac dependencies were not copied or linked.

**Ran (actual counts, 0 failures, 0 skips):**

| Suite | Checks |
|---|---|
| exact-bytes | 26 |
| authority | 13 |
| plan | 54 |
| plan-crash | 27 |
| **Total** | **120** |

**Not run.** The other 15 suites stop at `Cannot find module 'ethers'`, and that includes local-node (29) and relay (72).

**EDR process pairs (RELAY-LEDGER.md).** Not run, so I have no independent EDR evidence. The only pairs are CI's three, which I verified offline (§1). Repetitions were never counted as extra cases.

**Side effects.** The suite runs changed only the platform/node fields of four result files in the disposable copy. Originals were untouched, and the isolated temp parent held no leftovers.

## 6. Findings

| ID | Severity | Finding |
|---|---|---|
| R29-1 | High (evidence) | **Independent EDR execution is still zero.** Relay and local-node rest on one CI run plus the Mac, and the Linux relay result is reconstructed from logs. The offline digest agreement is consistent but not independent. |
| R29-2 | High (design) | **The lab witness expires at process exit.** Rollback protection is single-process only. Cross-process restart is untested for the lab, and the low-level `openLedger` without a witness still accepts a supplied header (bypass). R28-4 is partly closed. |
| R29-3 | Medium | **Commit-then-advance crash window.** Disk can be one record ahead of the witness, and there is no defined resolution. It must block once a witness is durable. |
| R29-4 | High (authority) | **Enrollment is simulated.** Dummy code, injected slots, and an enrollment sha over supplied JSON. No authenticated enrollment exists, so nothing yet ties the relay account to PQ keys. |
| R29-5 | Medium | **Proof coverage is partial.** It covers the codehash and two nonce slots. Key, epoch and pending slots and the account nonce are unchecked between anchor and head. |
| R29-6 | Medium | **Trust bottoms out at the local head header.** The roots are internally sound, but the head is not independently attested. |
| R29-7 | Low (latent) | **Reservation nonce ignores the floor.** It is the count of distinct prior nonces, so it only works at floor 0, which `start` enforces. This becomes a bug the moment a non-zero floor is admitted. |
| R29-8 | Low | **`lowerRelayUnresolved` is false on error results** (rows are empty). This is harmless now because line 40 blocks `'unknown'`, but the coupling should be made explicit. |
| R29-9 | Low (carry-over) | **Native cancellation is absent** (R28-2 residual). The signal stops at the adapter boundary. |
| R29-10 | Low | **Locks are sticky by design** (R28-5). Recovery from an abandoned lock is only a test-teardown action, with no reviewed operator procedure. |
| R29-11 | Info | **The CI "other suites" step checks only `passed` counts**, not check identities or content. |

Closed or improved since review 28:
- R28-3: roots are now verified.
- R28-6: receipt provenance is single-use and tip-bound.
- R28-2 (partial): the adapter now receives the signal.

## 7. One bounded next A3 recommendation

**A3-next: authenticated enrollment plus independent restart, still non-executable.**

Within one disposable EDR process family:
1. **Authenticated enrollment.**
   - Deploy the real Phil account bytecode (not the `0x60006000fd` dummy) into the disposable chain through a normal deployment transaction from a disposable deployer.
   - Register the PQ keys and epoch through the contract's own enrollment path.
   - Prove every enrollment slot (keys, epoch, pending, controlNonce, spendNonce) and the account nonce with eth_getProof at the anchor and the head.
   - Replace the supplied-JSON `enrollment` sha with a hash over the proven slot values.
   - Produce control and spend changes by real contract calls, not `setStorageAt`.
2. **Independent restart.**
   - Persist the witness in a separate directory and process: a disposable stand-in with its own disposable key and a monotonic counter, with CAS advance.
   - Kill the writer process. Start a fresh process that knows only the ledger path and the witness endpoint. Require it to reopen and to reject whole-tree restore and coordinated truncation.
   - Define and test the commit/witness ambiguity: kill between commit and advance, and require `blocked` on reopen.
   - Remove the witness-less low-level `openLedger` path from the lab surface, or make it refuse.
3. Fix the reservation-nonce floor (R29-7). Make error results' `lowerRelayUnresolved` explicit (R29-8).
4. Run three EDR process pairs plus the restart pair on two platforms, with one run by a party other than CI. Record actual counts.

Exit criterion: every result remains `executable:false`, every decision remains wait or blocked, and there is no signing integration, broadcast, bridge, public RPC or real key.

## 8. Gates

Adoption, execution and physical gates remain **open**. F1, F2 and F02-06 remain open. Unknowns remain blocked. This review is not a production certification.
