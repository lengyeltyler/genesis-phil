# Review 30 response — pinned startup and witness loss

Claude reviewed 32fdb93. All 215 review hashes, 131 checkpoint entries, 61 sources and 30 baseline pins matched before editing. The three original review files are preserved. Claude ran 120 checks across four suites and verified the prior normalized result offline. Dependency restrictions prevented independent execution of the sixteen other suites, including all EDR experiments.

## What the supervisor trusts

R30-2 and R30-3. In the contract experiment a separate one-shot Ed25519 enrollment authority signs one statement before the first ledger write. It binds the chain and genesis, proved anchor, enrollment digest, deployment transaction hashes and observed receipts, three addresses and code hashes, ordered slot layout hash, witness public key, count zero and the exact expected SHA-256 of ledger record zero. The initial digest is derived from the anchor, never imported from an existing ledger. The driver checks creation addresses, successful receipts, block hashes and transaction positions. It still supplies the evidence to the signing process. That process does not independently reconstruct the deployment or attest the local chain.

The trusted supervisor retains the returned authority public key, exact statement digest and latest acknowledged checkpoint digest outside the witness and ledger directories. A writer receives these pins separately from its input pipe. Replacing a key, layout hash, enrollment digest, receipt or signature fails before opening. An authentic old checkpoint also fails. The supervisor's first contact and launch environment are trust assumptions. These are disposable classical signing keys, separate from Phil's two-of-three SLH approvals.

The witness role runs in short-lived processes. Only the witness role creates and loads its disposable signing key in a private temporary directory. Numbered, exclusively created signed files persist the counter and predecessor. Each request reloads and verifies the bounded history against the pin and the supervisor's latest receipt. The test kills the witness process with SIGKILL after it reads persisted state at counts zero and one. Fresh processes must recover the same receipt. This does not simulate a power cut during a flush.

| Observation | Block reason or behavior |
|---|---|
| Missing or replaced newest checkpoint, stale receipt, or both directories restored while the supervisor survives | witness_rollback_suspected |
| Missing directory, lost key or wrong key | witness_lost. The live session refuses subsequent requests even if the key file reappears. No re-enrollment route exists. |
| Invalid statement or wrong signing identity | bootstrap_refused |
| Exactly one additional validated ledger record extending the witnessed tip | ledger_ahead_unwitnessed |
| Older or conflicting validated ledger history | ledger_rolled_back_or_forked |
| Witnessed reservation without a signed attempt | signature_incomplete |

R30-4. Both disagreement directions preserve evidence. Malformed or torn files can fail before classification. Only the test supervisor moves its own terminated child's lock and isolates copies for the next case. There is no runtime reclamation or repair. The directory-loss case uses a diagnostic probe. The key-loss case exercises the session latch.

**Remaining rollback limit.** The surviving supervisor detects restoration of both stores behind an acknowledged advance. A reservation lost before acknowledgement can still disappear if both copies return to the last matching checkpoint. Losing or rolling back the supervisor removes the external reference. No restart of the full process family, operator re-enrollment, independent custody or durable external monotonic service is established. The caller-controlled low-level witness interface remains test infrastructure. The separate nonce-zero and nonce-three controls do not gain this trust model.

## Decision and scope

R30-5. Empty reconciliation rows carry relayCoverageUnavailable as well as lowerRelayUnresolved. The decision model checks the negative coverage signal first and blocks with relay_coverage_unavailable. Two tests pass the new field through the disposable call site. A covered but unresolved predecessor still waits. The field cannot grant permission. The assembler does not call the reconciler. No PQ-18 output authorizes signing, submission or release in this experiment.

R30-6 through R30-9. A starting state with nonzero control or spend nonce remains refused. Consequently the current real-contract fixture cannot reach enrollment_changed through normal rotation. No proposal or finalization coverage is claimed. The test still uses slots 0 and 2, local snapshots and a single node. The retired mapping remains unproved. Same-height enrollment commitments must now agree. Native cancellation and abandoned-lock recovery are still open.

R30-1 and R30-10. The other seventeen CI suites now compare ordered check identities, counts and empty skip lists. The EDR comparison still uses normalized traces and check names. The artifact contains the four EDR JSON files. Project runs do not substitute for a separate reviewer's execution.

## Results

Mac arm64 ran 522 checks in nine suites. Inventory 106, bundle 52, stage 90, codec 36, exact bytes 26 and observation 66 ran with clean cached dependencies. Three fresh EDR groups agreed on local node 29, relay 76 and enrollment/restart 41. Count repetitions once. The eleven other suites contribute 284 prior Mac results, including 14 synthetic ready-flow checks. Recorded total is 806 across 20 suites.

A2–A6, F1, F2, F02-06, provider trust, adoption, execution, physically separate custody and power-loss validation remain open. Keep unlock optimization deferred.

## Linux execution

[Run 49579746042](https://github.com/lengyeltyler/genesis-phil/actions/runs/49579746042) passed all 806 checks on Ubuntu x64 at 3fe5171c0eb1efd98cfbc6dd2d652085b4ebcd7a. The [summary](results/linux-edr-comparison.json) records the comparison, suite counts and artifact digest. The downloaded archive matched GitHub's SHA-256 metadata. The four original JSON files are preserved under Linux names. The relay and A3 reports match Mac byte for byte and all three process groups have the same normalized digest. The remaining seventeen suites matched check names in order and reported counts. The evidence follow-up changes only docs, results and checksums.
