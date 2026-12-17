# Phil roadmap: quantum-resistant authorization and privacy

See the [current status](ROADMAP-STATUS.md) and [testnet MVP roadmap](TESTNET-MVP.md). The next delivery target is a repeatable test ETH transfer and restart rehearsal after the disconnected recovery gates pass. Historical entries below describe earlier checkpoints.

**December 16 decision.** Begin [versioned PQAI compatibility tests](pq-18/PQAI-ALIGNMENT.md) alongside A3. Preserve direct two-of-three SLH-DSA for regression. Before the bridge review, compare the December 11 devnet and December 14 leanSPHINCS formats, recovery and EOA migration semantics, and two-approval fees without aggregation. Record the security model for each layer. No silent verifier upgrades.

Historical decision recorded December 8, 2026, following the Vitalik post supplied by Tyler. This updates research priorities; it does not change code, deploy anything or certify compatibility.

## Target

Build a usable wallet with quantum-resistant authorization, robust recovery, and an explicit path to private transactions using transparent hash-based proofs. Aim for efficient client-side proving and reuse of Ethereum's verification tooling where justified. Keep privacy, authorization security, availability and usability as separately tested properties.

## Current position

PQ-10 integrates direct EVM verification of FIPS 205 SLH-DSA-SHA2-128s with two-of-three authorization, proof review and a disposable local workflow. Its transfers, amounts and recipients are public. It has no privacy protocol. Its verifier is immutable/pinned; it cannot silently switch to a future aggregation scheme. It is conceptually in the direct hash-signature smart-account category mentioned in the supplied post, not a verified implementation of leanSPHINCS or EIP-8288.

## Protocol evidence and uncertainty

[EIP-8288](https://eips.ethereum.org/EIPS/eip-8288) is a draft requiring EIP-8141. The version inspected describes dependency frames and recursive aggregation with leanSPHINCS/leanSTARK identifiers; it is not a finalized leanPCS-only specification. Activation requires a network upgrade. Do not implement an assumed PCS frame format or treat draft gas constants as Phil benchmarks.

The supplied post advocates leanPCS first, possibly without aggregated leanSPHINCS, and proposes a June target. Treat that as advocacy, not an agreed deployment date. Its claims about BN254 and completed formal-verification ingredients are attributed to the post, not independently established by this roadmap.

The [leanVM repository](https://github.com/leanEthereum/leanVM) explicitly describes itself as unstable and not production-ready. Its formal statements remain under review, and fidelity of the Rust implementation to the specification is work in progress. Component proofs do not establish the security of an integrated wallet, privacy circuit or deployment.

## Decisions and sequence

1. Complete restart-safe operation tracking next. Persist the exact intent and transaction hash before broadcast; test process interruption, reconciliation, identical rebroadcast and reorg handling. This remains necessary under either verification route. Avoid logging secrets; future private-operation journals will require a separate data-minimization design.
2. Retain direct standardized SLH-DSA verification as the research baseline. Keep its known gas, recovery and rollback blockers visible. Do not equate SLH-DSA, leanSPHINCS and leanPCS: the first two concern signatures; leanPCS is a polynomial-commitment verification building block.
3. Start a separate leanPCS compatibility study. Pin the actual specification, implementation revisions, parameters and devnet configuration. Map Phil's chain/account/domain/nonce/epoch/expiry binding into the proposed proof claims. Test wrong statements, keys, schemes, replay, unavailable aggregators and invalid aggregate proofs. No automatic downgrade or unreviewed verifier change.
4. Define the privacy application before claiming private transfers. Specify hidden amounts/parties, commitments, nullifiers, double-spend prevention, encrypted notes, viewing/recovery keys and metadata leakage. Assess quantum security of encryption as well as proofs. Transparent proofs alone do not make an application zero-knowledge or hide relay/network activity. Benchmark proving time, memory, proof size and end-to-end inclusion cost on target devices.
5. Gate any leanSPHINCS aggregation adoption separately. Require parameter-specific cryptanalysis, formal-proof coverage of deployed code, differential vectors, adversarial devnet tests and independent review. Shared tooling is a goal, not inherited assurance.
6. Design explicit authorized migration to a new account/version if needed. Preserve quorum, delay, revocation and recovery guarantees. Test failures and explain any privacy lost during migration. The existing immutable verifier is not upgradeable by this roadmap.

## Release gates and attribution

No production claim before independent security review, accepted network support where needed, proven resource bounds, durable recovery, and isolated-device validation. A transparent authorization route cannot serve as an automatic fallback for a private transfer if it would reveal protected data. Keep any privacy proof failure isolated from the direct authorization path at the application level; this does not remove Ethereum-wide consensus assumptions.

Codex prepared this alignment from the supplied post, inspected sources and local PQ-09/PQ-10 artifacts. Claude has not reviewed this roadmap. Earlier research packets remain unchanged.

## PQ-11 progress

Implemented durable submission records, exact-byte retry and separate-process reconciliation. Recovery-process interruption is tested with a surviving local chain. Full coordinator resume against a separately running lab node remains the next integration step; whole-wallet restart and power-loss safety are not yet established. See `pq-11/README.md`.

## PQ-12 progress

Separated the interface from a long-running disposable local chain/coordinator/signer service. Nineteen process-resume checks pass, including client termination after submission and reopening against the same service. Full service restart, durable pre-submission operation reconstruction, key-unlock policy and abandoned-lock recovery remain open. See `pq-12/README.md`.

## PQ-13 progress

Added an encrypted coordinator vault and explicit unlock on startup. Sixteen restart checks and nine storage checks pass, including process exit between journal write and coordinator save followed by exact-transaction recovery. The separate disposable chain must survive. Abandoned-lock/inconsistent-state recovery, paired rollback, production backup policy and independent review remain open. See `pq-13/README.md`.

## PQ-14 progress

Added offline consistency diagnosis and explicitly confirmed quarantine for stopped-owner locks. Twenty-nine integration checks and six guard checks pass. Recovery preserves vault/witness/journal bytes and blocks inconsistent state; it does not reconstruct witnesses or solve paired rollback. Independent review of the combined persistence and recovery design is the next gate. See `pq-14/README.md`.

## PQ-15 progress

Prepared an external review handoff and corrected a local-service request-handling failure found during Codex self-review. The focused before/after tests and all 29 combined integration checks pass. Use `pq-15/server.cjs` instead of earlier service entry points. No new Claude review has been submitted or received; the independent-review gate remains open. See `pq-15/CLAUDE-REVIEW-PROMPT.txt`.

## Claude review 02 received and verified

Claude's independent engineering review of PQ-05–PQ-15 is now available in `pq-review-claude-02/REVIEW.md`. Codex verified all 157 reviewed source hashes, closed the 215-file PQ-15 packet comparison gap, and reproduced the capacity, crash/lock and HTTP cases. The vault and signer lifetime limits change the immediate priority: bounded persistence and safe compaction come first, followed by owner-complete/host-bound locks, honest trust boundaries and reorg policy. No remediation is yet claimed by this intake. See `review02-intake/RESPONSE.md`.

## PQ-16 progress — December 10, 2026

Implemented a new bounded persistence format for F02-01/F02-02: separate unlock material, per-operation limits, authenticated operation index, terminal-record compaction, and signer proof-derived floors/current-nonce intent retention. Completed 105 real local transfers (210 approvals), 500 real revocation signatures with a frozen-clock proof fixture, 48 targeted checks and HTTP regression. The format is fresh-session only. Paired rollback and reorg availability remain open; this is not an independent review of the fix. Next priority: owner-complete, host-bound lock handling. See `pq-16/RESULTS.md`.

## PQ-17 progress and roadmap notes — Claude, December 10, 2026

PQ-17 (`pq-17/`) replaces every cooperative lock (service, recovery guard, signer state, journal writer, journal action) with owner-complete, atomically published records whose liveness is decided only from host, boot, PID-namespace and process-start identity. It defines a supported model (one host, one user, local unsynced filesystem) and refuses foreign, legacy and unverifiable owners. Recovery moves only proven-stale locks into evidence after exact confirmation and can resume after interruption. Executed on Linux only; the macOS adapter must pass on the Mac before use. See `pq-review-claude-03/REVIEW.md`.

Requirements recorded from the reviewed public sources (no algorithm or protocol change follows from them):

- **Deploy, verify, then fund.** A multi-key account must be deployed, and its codehash, verifier profile and key configuration verified, before it receives funds or permissions. Do not fund a counterfactual address. (Vitalik, "What would break if we lose address collision resistance?", ethresear.ch, 2021: not-yet-created multi-user wallets are the unsafe case. Its figures are classical, not quantum claims.)
- **Wallet authorization is not consensus or finality.** Phil's SLH-DSA quorum authorizes transfers; whether an included transfer stays final depends on Ethereum consensus, whose post-quantum transition is separate work. Track consensus proposals as external dependencies with their own failure modes.
- **PQ-orbit is a proposal, tracked only.** The Ethlabs "fastest path to pqai consensus: pq-orbit" post (ethereum-magicians, December 10, 2026) targets validator signatures (leanXMSS), with its authors' Q1 2027 target and disputed security and censorship-resistance arguments. It does not select or change wallet signatures.
- **No automatic algorithm change.** Any move away from FIPS 205 SLH-DSA-SHA2-128s requires an explicit new account version, new keys, a migration procedure and independent review. No fallback or upgrade path may switch verifiers silently.

## PQ-17 Mac validation and PQ-18 reorg design — Codex, December 10, 2026

PQ-17's Mac validation passed: 17 lock checks (without the optional FUSE case), 11 recovery checks, two compatibility checks, 29 integration checks, and a 500-signature soak through its signer and lock path. PQ-16's final-source integration and floor reruns passed 29 and nine checks. Nine derived files matched the derivation rules. No Mac parser fix was needed. Original source and Claude's Linux results were preserved; results reside in the separate `work/pq17-mac-validation` directory and the workspace report `outputs/Phil-PQ17-Mac-Validation.md`. Real reboot, power loss and physical isolation remain untested.

The next design is `pq-18/REORG-DESIGN.md`: separate historical inclusion from current observation and permitted action; distinguish relay-nonce consumption from wallet-authorization invalidation; permit only reviewed exact-byte retry or a separately reviewed revocation through a scoped recovery lane. Preserve signer floors and fail closed when pruned history or checkpoint conflict prevents safe recovery. Locally confirmed outcomes remain provisional. F02-06 is not closed by this document.

Implement and validate the evidence model, scoped action gates and interrupted recovery before P16-02 unlock optimization. Do not simply skip locally completed journals: any cached gate release must be invalidated when its chain evidence changes. This is a Codex design; Claude has not reviewed it and no executable behavior changed.

## PQ-18 review 04 received — December 10, 2026

Claude reviewed the initial design in `pq-review-claude-04/PQ18-DESIGN-REVIEW.md`. Codex incorporated corrections in the design's authoritative review-resolution section: mining-free ancestry-aware observation, ordered actions, outer-revert treatment, intent visibility, service-bound plans and bounded versioned storage before command integration. No executable behavior changed. Acceptance scenarios remain unexecuted.

Three qualifications remain: below-floor retry needs a separate branch/evidence policy; a contiguous coordinator index cannot replace signer cancellation evidence; canonical-anchor caching preserves historical inclusion but does not refresh current authorization. Public-mempool replacement, re-anchoring, cancellation-intent abandonment and production finality remain blockers. The revised design has not been reviewed by Claude. Next implement the isolated observation/decision layer, leaving signing and broadcasting disconnected until the later gates are validated.

## PQ-18 isolated prototype — Codex, December 10, 2026

Added a read-only, mining-free collector using proof-verified account/storage and relay nonce at one captured local root, retained signer-checkpoint comparisons, bounded retries and provider-observed receipt classification. Added a pure ordered decision model with non-executable results, explicit intent/request binding and conservative unknown relay occupancy. All 60 synthetic-provider/real-MPT and pure-model checks pass; see `pq-18/README.md` and `pq-18/results/isolated-tests.json`.

The modules are not imported by signing, submission, server or unlock entry points. No live-chain lifecycle or persistence validation is claimed. Pending-pool inspection, actual read-only signer queries, authenticated coordinator evidence, signer-side ancestry enforcement, versioned plans/storage and full dependent-action gates remain unimplemented. F02-06 stays open and unlock behavior is unchanged.

## PQ-18 offline intent/evidence extension — Codex, December 10, 2026

Added locked read-only signer intent queries and an offline coordinator scan using explicit trusted public binding and passwords. It authenticates existing encrypted records, checks index coverage and envelope/journal consistency, preserves signer-only and prepared cancellation evidence, and refuses incomplete/pruned history as a basis for retry. No key vault is read. Wallet data remains unchanged; temporary cooperative lock files are created/released. Existing service/signing/submission/unlock entry points do not import the extension.

All 30 evidence checks and 60 observation/model regressions pass on synthetic local fixtures. Structural journal checks do not independently verify embedded wallet signatures; output is a snapshot, not an action capability. See `pq-18/README.md`. Pending-node inspection, signer-side ancestry enforcement, versioned plan persistence and execution integration remain future work. Next review this evidence boundary, then build bounded versioned persistence while keeping execution disconnected.

## PQ-18 boundary review and disconnected plan store — Codex, December 10, 2026

Self-review found that the aggregate snapshot hash covered coordinator files but not signer/query scope; it now binds both. Relevant attempt summaries expose journal byte fingerprints, and file readers recheck opened-descriptor ownership/permissions. Offline service-instance values remain inspection identities, not active execution leases.

Added a separate `Phil.PQ18.Session.v1` store with explicit `disconnected-plan-store` kind, bounded record/index/staging files, explicit replacement, session-bound expiring one-use plans, indexed integrity checks and reviewed staged roll-forward. Consumption durably records **no execution**, not a submitted transaction. No old wallet migration, source-key access, RPC, signing, broadcasting or execution bridge was added.

All 131 current checks pass (60 observation/model, 33 evidence, 38 plan-store). Interruption tests use controlled exceptions and reopen, not actual killed-process or power-loss validation. Plan-store stale-lock and torn-stage recovery remain explicit blockers. See `pq-18/EVIDENCE-BOUNDARY-REVIEW.md` and `pq-18/PLAN-STORE.md`. Independent review and crash/lock policy precede live action-gate integration; F02-06 remains open and unlock optimization stays deferred.

## PQ-18 actual process-crash recovery — Codex, December 10, 2026

Added plan-store-specific reviewed stale-lock quarantine and separate stale-guard takeover using the established host/process identity protocol. Bounded archives preserve exact lock bytes; data fingerprints prevent stale review use. Active, foreign, malformed, legacy and unrecognized owners remain refused. Interrupted quarantine resumes through guard takeover and a fresh lock review, followed by separately reviewed staged-data recovery.

All 21 actual process-crash/recovery checks pass, including child exits during prepare/consume at each durable boundary, SIGKILL and interrupted recovery. All 38 plan-store regressions pass again. With the unchanged earlier suites, PQ-18 has 152 recorded passing checks. This closes the previously unimplemented plan-store stale-lock recovery slice, not F02-06 or production readiness. Torn staging, physical power loss, actual reboot and a live action bridge remain unaddressed. Next independent review: see the workspace handoff `outputs/Phil-PQ18-Claude-Implementation-Review.txt`.


## PQ-18 review 05 intake and retained attempts — Codex, December 10, 2026

Verified all 22 Claude-reviewed files before editing. Implemented F2 in new v2 plan-store/session records: every consumed plan and attempt is retained across replacement, bounded at 16 attempts and the existing byte limits. No eviction or old-format migration. Re-ran 47 plan-store and 27 actual process-crash checks; all pass, including prior-history retention through interruptions. The unchanged 93 observation/evidence checks were not rerun.

F1 is still open; scoped internal evidence/decision assembly is specified in `pq-18/PLAN-ASSEMBLER-DESIGN.md`, not implemented. The slot 0/2 sole-store assumption is explicit; pair tests remain pending. See `pq-18/REVIEW05-RESPONSE.md`. Execution remains disconnected; F02-06 and unlock optimization are not closed.


## PQ-18 scoped disconnected assembler — Codex, December 10, 2026

Implemented internal operation/journal selection, chain collection bracketed by offline scans, derived context/action and fresh re-derivation at no-execution consumption. Only current-instance issued plans are eligible. No caller-supplied context/action is accepted by the assembler.

131 fresh checks pass: 24 actual acquisition, 14 private stand-in flow, 33 existing evidence and 60 existing observation/model. Actual pending-pool state stays unknown, so the real path cannot create ready plans; positive flow tests are explicitly synthetic unit evidence. Prior F2 history preservation is unchanged. See `pq-18/ASSEMBLER-RESULTS.md`. Next combined Claude review of F1/F2; no execution connection, F02-06 closure or unlock optimization.


## PQ-18 review 06 — Codex, December 11, 2026

Implemented source-root authority registration and assembler/scanner enforcement for R6-1 within the cooperative single-root scope. No actual source was registered. Added commit/recovery transition validation for R6-3, with complete prior-record evidence in bounded transaction-stage v2 (128 KiB). Older stages are refused/preserved.

170 relevant checks pass; 60 unchanged observation/model checks remain earlier evidence. Independent review pending. Registration interruption recovery is not implemented; power loss/reboot and global clone/rollback guarantees remain absent. See `pq-18/REVIEW06-RESPONSE.md`. Next define a disconnected inclusion-retaining journal for R6-2 and consistency checks for R6-4. Signing/broadcasting, F02-06 closure and unlock optimization remain disconnected/deferred.


## PQ-18 retained inclusion model — Codex, December 11, 2026

Added pure versioned observation-journal transitions and scanner support. Retained inclusion survives receipt disappearance/reorg, and observation updates require the collector's exact scope. Legacy false-observed post-inclusion selections are conservatively refused. No live source writer or migration changed.

167 relevant checks pass; 94 unchanged authority/store/crash results remain earlier evidence. R6-2 remains a live-integration gap despite the new disconnected model; independent review and bounded persistence/recovery are next. See `pq-18/INCLUSION-RESULTS.md`. No execution, signing, broadcasting or unlock optimization.


## PQ-18 review 07 containment — Codex, December 11, 2026

Verified all 52 reviewed hashes. Scanner now refuses unsealed new-format journals (R7-1 containment, adoption blocker remains). Added decision-level head-behind guard (R7-2) and exact authority-field validation with actual source scope applied last (R7-3). 177 relevant checks pass; 94 unchanged earlier authority/store/crash results are not fresh runs. See `pq-18/REVIEW07-RESPONSE.md`. Next: authenticated, bounded journal persistence and crash recovery; no execution connection or migration.


## PQ-18 sealed journal persistence — Codex, December 11, 2026

Added a bounded per-operation session-key-authenticated journal store, scoped writer, staged roll-forward, stopped-lock quarantine and scanner authentication. Four actual child exits cover the durable write boundaries. 141 checks pass in this step; 160 unchanged prior results bring recorded counts to 301. Latest work is not independently reviewed.

No real source migration/export writer or execution connection was added. Latest-revision/export policy, initialization/recovery interruption gaps, global quotas, physical durability, live evidence and F1/F2/F02-06 remain open. See `pq-18/SEALED-JOURNAL-RESULTS.md` and `ROADMAP-STATUS.md`.


## PQ-18 review 08 and GitHub publication — Codex, December 11, 2026

Verified all 68 reviewed hashes. Added registered authoritative-current journal checks, a separate research registry/snapshot directory and unchanged-observation no-op behavior. Added rollback, misplaced-operation and transition-gap tests. 151 relevant checks pass; 160 earlier unchanged results yield 311 recorded checks. Latest fixes await independent review. KDF cost, shared AAD, guard recovery, whole-store rollback, live adoption and F1/F2/F02-06 remain open.

Publishing the research and progress on `research/pq18-recovery-progress` in `lengyeltyler/genesis-phil`; no main merge or deployment. See `pq-18/REVIEW08-RESPONSE.md` and `ROADMAP-STATUS.md`.

## December 11: review 09 follow-up

Authenticated store identity and pinned registration now reject fresh-store substitution. Added 13 identity/scanner checks and a design-only snapshot export contract. Recorded total 324 (164 fresh relevant, 160 prior unchanged). Independent review pending; live execution/adoption and unlock optimization remain deferred. See pq-18/REVIEW09-RESPONSE.md and ROADMAP-STATUS.md.

## December 11: review 10 follow-up

Read-only authenticated snapshot classification now distinguishes five states and provides specific scanner refusals. Export recovery decisions are design-only. Recorded total 340 (144 fresh relevant and 196 prior unchanged); independent review pending. No writer, migration, execution connection or unlock optimization. See pq-18/REVIEW10-RESPONSE.md.

## December 11: review 11 follow-up

Added forward-compatible export-state refusal and missing snapshot regression cases. Proposed v3 ancestry and revised recovery/quota ownership for review; no format change or writer. Recorded total 346: 100 fresh relevant checks, 246 prior unchanged. See pq-18/REVIEW11-RESPONSE.md.

## December 11: review 12 follow-up

Reserved-name root guard now refuses unknown pq18-* artifacts. Added three checks and amended design-only v3 hashing/re-sealing and source-version gates. Recorded total 349: 103 fresh relevant, 246 prior unchanged. No v3 or writer implementation. See pq-18/REVIEW12-RESPONSE.md.

## December 11: review 13 follow-up

Added standalone exact-byte digest/strict-base64 helpers with vectors, plus the mid-scan reserved-name regression. Runtime store/scanner code unchanged. Recorded total 376: 52 fresh, 324 prior unchanged. No v3 format or export writer. See pq-18/REVIEW13-RESPONSE.md.

## December 11 review 14 follow-up

Claude reproduced 376 checks at 68533db on Linux. The new isolated v3 codec exercises authenticated ancestry, exact bytes and fork diagnostics through revision 64. Fresh Mac passes total 127 including 35 codec checks. Eleven incomplete reruns leave 284 prior results, for 411 recorded across fourteen suites. See [review response](pq-18/REVIEW14-RESPONSE.md). Independent codec review precedes any stage experiment. Storage, recovery routing, export and execution remain disconnected from v3.

## December 12 UTC review 15 follow-up

Claude reproduced all 411 previous checks on Linux at d9ab6de. The disconnected v3 journal experiment now binds encryption to type, scope and store identity and verifies one exact before/after pair in memory. The maximum stage fits the journal cap but exceeds the proposed export cap. Fresh Mac checks total 149 plus 284 prior, for 433 recorded across fifteen suites. [Review 16](pq-18/CLAUDE-NEXT-REVIEW.md) precedes any recovery experiment. No storage or execution integration.

## December 12 UTC review 16 follow-up

Claude reproduced all 433 earlier checks on Linux at 324d763. The in-memory stage assessment now distinguishes an exact parent, an already installed child, unrelated or stale evidence and an invalid stage. Ordinary decode remains parent-only. Fresh Mac passes total 163 plus 284 prior, for 447 recorded across fifteen suites. [Review 17](pq-18/CLAUDE-NEXT-REVIEW.md) precedes further recovery modeling. No filesystem or execution integration.

## December 12 UTC review 17 follow-up

Claude reproduced 447 prior checks on Linux at cdd5c35. The disconnected v3 model now checks temporary bytes alongside the current record and stage. It recognizes the two-child recovery interruption and preserves inconsistent evidence. Fresh Mac passes total 186 plus 284 prior, for 470 recorded across fifteen suites. [Review 18](pq-18/CLAUDE-NEXT-REVIEW.md) precedes any further recovery work. No runtime adoption or execution integration.

## December 12 UTC review 18 follow-up

Claude reproduced 470 prior checks on Linux at 37a22a8. The disconnected v3 model now detects changed evidence even when diagnostic labels match. Fresh Mac passes total 203 plus 284 prior, for 487 recorded across fifteen suites. [Review 19](pq-18/CLAUDE-NEXT-REVIEW.md) precedes further recovery work. No filesystem adoption or execution integration.

## December 12 UTC review 19 follow-up

Claude reproduced 487 prior checks on Linux at 72a9d5d. A disconnected one-shot session now binds public context and compares fresh evidence with its own private review. It cannot detect a change restored between observations or provide actual locking. Fresh Mac passes total 218 plus 284 prior, for 502 recorded across fifteen suites. [Review 20](pq-18/CLAUDE-NEXT-REVIEW.md) precedes further recovery work. No runtime adoption or execution integration.

## December 12 UTC review 20 follow-up

Claude reproduced 502 prior checks on Linux at 41cea9f. A separate in-memory review bundle now binds the source, registration, owner records, hold generation, sorted inventory, stage evidence and snapshot classification to one confirmation. Fresh Mac passes total 259 plus 284 prior, for 543 recorded across sixteen suites. [Review 21](pq-18/CLAUDE-NEXT-REVIEW.md) precedes further work. No real locks, recovery execution or runtime adoption.

## December 12 UTC review 21 follow-up

Claude reproduced 543 checks on Linux at b7de409. A read-only adapter now observes only disposable inventory fixtures. Simulated confirmations include a fresh hold nonce. Fresh Mac passes total 305 plus 284 prior, for 589 recorded across seventeen suites. [Review 22](pq-18/CLAUDE-NEXT-REVIEW.md) should verify Linux behavior and the remaining path and exclusion limits. No runtime wiring or execution.

## December 12 UTC review 22 follow-up

Claude reproduced 589 checks on non-root Linux at 24d4468. The disposable harness now retains directory descriptors through teardown. The reader checks permissions and compares two complete reads. Changes completed before both reads can remain invisible. Fresh Mac passes total 319 plus 284 prior, for 603 recorded across seventeen suites. [Review 23](pq-18/CLAUDE-NEXT-REVIEW.md) precedes any fixture lock model. Runtime adoption stays blocked.

## December 12 UTC review 23 follow-up

Claude reproduced 603 checks on non-root Linux at 2cfa88f. The disposable reader now detects overlapping cooperative writes during one scan. Direct writes can still pass. Fresh Mac passes total 330 plus 284 prior, for 614 recorded across seventeen suites. [Review 24](pq-18/CLAUDE-NEXT-REVIEW.md) precedes a fixture lock decision. Runtime adoption remains blocked.

## December 12 UTC review 24 follow-up

Claude reproduced 614 checks on non-root Linux at 2789592. The disposable harness now retains an exclusively created sibling lock and checks it around each scan. Direct writers can still ignore it. Fresh Mac passes total 346 plus 284 prior, for 630 recorded across seventeen suites. [Review 25](pq-18/CLAUDE-NEXT-REVIEW.md) precedes any fixture decision integration. Runtime adoption stays blocked.

## December 12 UTC review 25 follow-up

Claude reproduced 630 checks at d7fe9ca. A disposable bridge now verifies fixture evidence through decision and release. Timestamp drift and replacement during disposal have explicit tests. Mac passes total 375 fresh plus 284 prior, for 659 recorded across seventeen suites. [Review 26](pq-18/CLAUDE-NEXT-REVIEW.md) covers the full milestone. Subsequent packets follow the [MVP checklist](TESTNET-MVP.md), starting with real local-node observations and pending-evidence limits.

## December 13 UTC review 26 follow-up

Claude reproduced 659 checks on non-root Linux. Fixed restrictive-mask retirement and froze the fixture reader. The [local node packet](pq-18/LOCAL-NODE-RESULTS.md) demonstrates proof and receipt observation, rewinds, competing pending transactions and blocked outcomes. Fresh Mac passes total 405 plus 284 prior, for 689 recorded across eighteen suites. [Review 27](pq-18/CLAUDE-NEXT-REVIEW.md) precedes further A3 work.

## December 14 UTC review 27 follow-up

Claude reproduced 660 checks on Linux and confirmed restrictive cleanup. Native EDR was missing. The [relay packet](pq-18/RELAY-LEDGER.md) exercises proof-relative nonces, linked replacements, restart, orphaned receipts and foreign consumption. Mac passed 446 fresh plus 284 prior for 730 recorded. [Review 28](pq-18/CLAUDE-NEXT-REVIEW.md) covers both EDR suites. A3 needs authenticated source and enrolled intent evidence.

## Review 28 follow-up

[Root checks and disposable custody](pq-18/REVIEW28-RESPONSE.md) extend A3 through four consecutive relay nonces. The prototype detects rollback only while the lab retains the expected tip. Mac passed 477 fresh plus 284 prior for 761 recorded. [Linux CI](https://github.com/lengyeltyler/genesis-phil/actions/runs/49371625518) passed all 761. [Review 29](pq-18/CLAUDE-NEXT-REVIEW.md) includes offline review of Linux results. No execution bridge or public testnet use.

## Review 29 follow-up

[Local enrollment and writer restart](pq-18/REVIEW29-RESPONSE.md) exercise the Phil research contract, the two independent nonce changes and loss of a writer with a surviving signed witness. Mac passed 507 fresh plus 284 prior for 791 recorded. Linux CI passed all 791. [Review 30](pq-18/CLAUDE-NEXT-REVIEW.md) covers this packet. A3 stays open for independent trust, witness loss and account-wide history.

## Review 30 follow-up

[Signed startup and witness loss](pq-18/REVIEW30-RESPONSE.md) distinguish ledger-ahead from rollback and block unavailable coverage. Mac passed 522 fresh plus 284 prior for 806 recorded. Linux CI passed all 806. [Review 31](pq-18/CLAUDE-NEXT-REVIEW.md) should examine the surviving supervisor assumption, independent execution and unresolved account history.

## Review 31 follow-up

[Joint process loss](pq-18/REVIEW31-RESPONSE.md) tests six cuts around one reservation. The lab custodian must survive. [Review 32](pq-18/CLAUDE-NEXT-REVIEW.md) should challenge that boundary. A3 remains open and no live path is enabled.
