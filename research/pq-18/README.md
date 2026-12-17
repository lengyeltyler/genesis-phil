# PQ-18 isolated observation and decision prototype

Current review-07 status: unsealed observation journals are refused by the scanner. Earlier saved-fixture acceptance is superseded. Head-behind decisions are blocked and authority options cannot override source scope. A subsequent standalone sealed journal store and authenticated scanner read path are implemented; source adoption and independent review remain pending. See SEALED-JOURNAL-STORE.md. See REVIEW07-RESPONSE.md.

Implemented by Codex following Claude review 04. This directory contains a **disconnected, read-only prototype**, not a replacement wallet entry point. No server, signer, submission, recovery CLI or unlock flow imports these modules. F02-06 remains open.

## Components

- `observe.cjs`: `collect({rpc, trusted, signerCheckpoints, operation, previousInclusion, now, timeoutMs})`. Only five read RPC methods are allowed: chain ID, blocks by number, account/storage proofs, transaction receipt and transaction by hash. No mining, signing, persistence or broadcasting. Collection is limited to three attempts with per-call deadlines (5 seconds default). A timeout cannot cancel an arbitrary injected transport; the adapter remains responsible for transport cancellation/resource cleanup.
- `proofs.cjs`: proof helper copied from PQ-16's review module, with the already-verified account nonce added to the return value. Uses the existing installed EthereumJS trie and ethers dependencies. No package changes.
- `decision.cjs`: `decide(input)` is a pure planning function. Every result includes `executable:false`. A proposed action is never permission or a capability to send. No storage or RPC calls.
- `fixtures.cjs` / `tests.cjs`: synthetic provider/header/receipt fixtures with genuine Merkle Patricia account/storage proofs, plus deterministic model cases. No private keys, signatures, chain deployments, funds or transactions are created.

## Collector boundary

The caller supplies trusted local enrollment (chain 31337, genesis, relay, pinned account/verifier/token code hashes, profile and storage slots), at least two distinct signer checkpoint summaries, and optional previously validated journal metadata. The collector itself does not authenticate enrollment files, parse/validate raw signed journals or read signer files. The separate offline evidence reader below now checks existing file bindings and structural journals, but is not wired into the collector or execution paths. In particular, receipt matching against supplied journal fields is not a substitute for validating the original raw transaction and authorization.

`now` is an explicit canonical decimal timestamp. Headers must be within the existing local 120-second freshness policy. The collector captures existing H without mining, reads proofs at H's height, verifies them against H.stateRoot and rechecks every read block at the end. A header change or incomplete evidence causes retry/unavailable. Retained signer checkpoint hashes are compared against the provider's canonical blocks; a taller incompatible branch remains a conflict. Lower H is a regression.

The collector derives current epoch, wallet nonce, key configuration, pending-control state, account execution-lock state and relay nonce from proofs, checking pinned code hashes/profile. It does **not** collect spendable token balances or provide a full signing review/simulation. Proofs establish consistency with the captured root. Headers and canonical ancestry are trusted local-provider input, not independently verified consensus. Rechecking number-bound reads does not provide an atomic or malicious-provider-resistant chain view.

Matching receipt/event data remains labelled provider observation, without receipt-trie proofs. Last inclusion is retained if a receipt disappears; absence with the old block still canonical is uncertain, not proven reorg. Receipt data after H is refused. The collector does not return a finality claim.

`pendingRelay` is always `unknown`: no pending-pool enumerator is implemented. `isCollected(result)` distinguishes in-process collector results from arbitrary objects, but is not an authorization capability and does not establish continued freshness. Inputs are cloned before asynchronous collection; outputs are deeply frozen.

## Model boundary

The model consumes an observation, normalized original operation, intent summary, explicit current time, pending-relay classification and lower-predecessor flag. See `model()` in `tests.cjs` for the complete fixture shape. Unsigned/invalid journal fields must never be used as authenticated inputs by a future integration.

Intent summaries identify the exact epoch/nonce and required signing slots; they include coordinator completeness/cancellation and each queried signer's revision, floor, availability, retention, revocation latch and retained transfer digest. Missing evidence or a different retained digest prevents retry. These summaries can now be produced by the disconnected offline query/scan below. The model tests also use explicit fixture summaries. No automatic execution-path integration or pending-node adapter exists.

Decision ordering follows the revised design: unavailable evidence; branch restrictions; receipt uncertainty; local inclusion; authorization invalidity at H; intent completeness/cancellation; floor; relay order/occupancy; action review and 30-second retry margin. Cancellation selects the revocation lane, never a transfer retry. An outer revert with a still-current wallet authorization recommends revocation when relay conditions permit. Floor conflicts have no exception.

`release_submission_gate_at_H` means only that the old row can be considered for provisional release. It does not authorize any new operation, clear a signer latch, bypass enrollment compatibility or establish finality. The future account-wide gate must separately validate every dependent action. Likewise `clear_local` is an explicit model assumption to test a branch, not a claim the collector established a free nonce. Feeding actual collector output without a pending adapter produces a blocked relay decision.

## Validation

From repository root:

```sh
node research/pq-18/tests.cjs
```

**60 isolated checks passed** on macOS arm64, Node v22.14.0. Evidence: `results/isolated-tests.json`. Coverage includes real MPT verification on synthetic state, incorrect binding/proof claims, moving/incompatible branches, missing history, provider timeout, receipt outcome distinctions, re-inclusion, uncertainty, ordered overlapping cases, cancellation evidence, floor refusal, relay gaps/conflicts, retry-time boundaries and input immutability.

These are not local-chain lifecycle, restart, persistence, physical-device, production-network or independent-review results. Early fixture/helper errors were corrected before the recorded passing run. Existing PQ-16/PQ-17 sources and prior results were not modified.

## Next prerequisites, still disconnected

Review the collector, model and offline evidence reader. A separate bounded plan-store prototype now exists (see PLAN-STORE.md); review its staged protocol and remaining crash/lock limitations before connecting any action gate or command. Pending-pool inspection, signer-side ancestry enforcement, full signature validation, fresh final preflight and account-wide dependent-operation checks remain prerequisites. Unlock optimization remains last.


## Read-only intent and coordinator evidence extension

`signer-intent.cjs` exports `querySigner(query)` and `withSignerQueries(queries, callback)`. Each query identifies explicit state/witness paths, an in-memory password, expected public key/enrollment, slot and canonical decimal epoch/nonce. Existing PQ-17 signer locks serialize reads with cooperating writers. Multi-signer queries hold all locks, sorted by path, through the snapshot callback and final byte checks. The query validates the encrypted format, witness hash/id/revision, public enrollment, retained checkpoint, floor and intent entries. It never signs, updates a checkpoint or prunes state.

Returns: requested epoch/nonce/slot, revision, floor, availability/retention, retained transfer digest, revocation-latch presence, retained checkpoint and state/witness fingerprints. An absent intent at or above the floor is distinguished from pruned history below it. This is stored local evidence, not proof of chain freshness. No key, password, ciphertext or signature is returned. The existing format encrypts secret material and metadata together, so the reader necessarily decrypts the whole signer record internally; it drops secret references and zeroes plaintext/key buffers where available. JavaScript strings cannot be promised securely erased. Separate metadata encryption is a future format decision.

`coordinator-evidence.cjs` exports `inspectEvidence({directory, password, binding, epoch, nonce, signerPasswords, maxRecords})`. `binding` is the independently trusted complete PQ-16 public session metadata. It must not be blindly accepted from the same untrusted directory merely to satisfy equality checks. The two supported slots remain 0 and 2. No key vault is opened: `keys.json` is neither needed nor read.

The scan is **offline only**. It acquires the recovery guard and service lock, refuses existing locks without clearing them, holds both signer locks and takes journal action locks while inspecting matching journals. Root/paths must be private, owned by the current user, non-symlinked and on PQ-17-supported local storage. Use canonical real paths; macOS Documents/Desktop session placement remains refused. The callback lock order is guard → service → sorted signer locks → journal action lock. It never acquires a signer lock under journal locks, writes journal data or calls recovery clearance. Existing execution entry points remain unchanged.

It authenticates the operation index and every encrypted operation, checks contiguous IDs, session/enrollment bindings, known states and computed envelope digests, and structurally validates each raw relay-signed journal against the encrypted request/digest. All journals must match operations and saved submissions must retain journals. An authenticated contiguous orphan operation is included and reported as `indexLag`; it is not silently adopted or rewritten. Every prepared or later revoke at the requested epoch/nonce counts as sticky cancellation. Signer-only revocation remains visible even without a coordinator record.

`coordinatorComplete:true` means this scan covered the local coordinator records under the single-host cooperative model. It never substitutes for signer retention, means nothing about globally published signatures, and does not rule out coherent rollback. Journal validation verifies the outer relay signature/structure, not the embedded SLH-DSA signatures. Coordinator identity/enrollment authentication still depends on the trusted caller binding. Checkpoint cryptographic/ancestry validation is a separate layer.

Return data includes matching public operation summaries, relevant attempt hashes/nonces in ascending order, the two signer summaries, inventory counts, a snapshot fingerprint and the temporary service-lock instance. The service lock is released before return: this instance identifies the inspection, not a live execution session or reusable plan. A future action must collect/revalidate evidence under its own active session and locks. Errors return unavailable/incomplete evidence with a generic reason; direct signer-query failures reject without returning partial evidence.

Bounds: at most 10,000 operation files and 10,000 journal files; operation files <=256 KiB, journal/signer files <=2 MiB, general index/metadata <=4 MiB. Caller work limits may be lower; exceeding them makes the result incomplete, never a truncated successful scan. At most 64 matching operations are summarized; exceeding that scope is an explicit availability limit. Unknown/staging files, journal locks, mismatches or inconsistent inventories cause refusal. No automatic cleanup is provided. Full-capacity performance has not been benchmarked.

“Read-only” means wallet data is unchanged. Querying does create and release private lock/owner-temporary files; it is not a zero-write forensic mount reader. Query interruption can leave locks requiring the existing separately confirmed recovery process. This extension does not modify that process or claim power-loss safety.

### Evidence extension validation

```sh
node research/pq-18/evidence-tests.cjs
node research/pq-18/tests.cjs
```

**33 evidence checks and all 60 observation/model regressions pass.** Evidence tests use disposable, encrypted synthetic signer records, authenticated coordinator records and one test-only outer relay-signed journal. No SLH-DSA signing, RPC, broadcasting or real wallet data is used. Every query test compares all fixture file bytes before/after, including pre-existing lock files. Tests cover missing responses, prepared cancellation, pruned history, index gaps/orphans, wrong passwords/enrollment, witness inconsistency, symlink/private-file refusal, lock contention, changed snapshot detection and journal disagreement. The test-only journal has placeholder inner signatures, demonstrating structural validation rather than claiming wallet-signature verification.

Helpers `signer-codec.cjs` and `journal-check.cjs` copy only the existing PQ-17 decryption/validation routines without signing or broadcasting exports. `evidence-encoding.cjs` copies the existing PQ-05/06/09 envelope encodings with dependency resolution relative to the module, avoiding the old helpers' working-directory dependency. Existing format/algorithm parameters are unchanged. Results are in `results/evidence-tests.json`; no independent review or production readiness is implied.


## Bounded plan persistence extension

`plan-store.cjs` adds a separate new-format, owner-private plan store. It does not migrate or mutate the source wallet. Plans bind operation/journal/evidence hashes, signer snapshots, H and the active **store** service instance. Strict fields exclude keys, raw transactions and signatures. Records/index/staging have explicit limits; staged recovery requires exact-hash confirmation. Restart invalidates ready plans; consumed plans cannot be consumed twice through the API.

Consumption records `consumed_without_execution` and returns `executable:false`. It does not make a network attempt. The caller-supplied `currentContext` is compared with the reviewed context; this is not a live evidence query. There is intentionally no path from the model or offline scanner into a signing/broadcast action.

The boundary review corrected the aggregate evidence fingerprint to include session/query scope and signer summaries, added journal-byte fingerprints to relevant attempts, and repeated private-file checks on opened descriptors. See `EVIDENCE-BOUNDARY-REVIEW.md` for findings and remaining trust assumptions.

`node research/pq-18/plan-tests.cjs`: **38 checks passed**. Combined current evidence: **131 checks** (60 observation/model, 33 evidence, 38 plans). Staged interruption tests use exceptions at durable boundaries and close/reopen, not real process-kill or power-loss tests. Plan-store-specific stale-lock recovery has since been added (see PLAN-LOCK-RECOVERY.md); torn-stage recovery remains blocked. Do not point the earlier wallet recovery tool at the new store.

See `PLAN-STORE.md` for API, quotas, format and commit protocol. Next is independent review plus explicit plan-store crash/lock recovery design, before connecting a live revalidation/action gate. Full wallet migration, automatic execution and unlock optimization remain unimplemented.


## Actual process-crash and reviewed lock recovery

`plan-lock-recovery.cjs` adds explicit review/quarantine for recognized stopped-owner service/action/writer locks and a separately confirmed stale recovery-guard takeover. Only lock artifacts move into bounded evidence storage. Active/foreign/legacy/unknown owners remain refused. Existing plan data, source wallet data and execution entry points are unchanged.

**21 new process-crash/recovery checks pass**, plus a fresh pass of all **38 plan-store regressions**. The earlier unchanged 60 observation/model and 33 evidence checks bring the recorded total to **152**. This milestone uses real child process exits and a SIGKILL, including interrupted recovery itself. It does not establish power-loss or real-reboot behavior. See `PLAN-LOCK-RECOVERY.md` for the confirmation sequence, evidence quotas and test scope.

Next is independent review of the entire disconnected PQ-18 implementation. No live action bridge or unlock optimization has been added.


## Review 05 response: retained attempt history

Claude's full reviewed baseline matched before this change. The plan store now requires a new v2 session and record format, retaining each consumed plan's full context and attempt across replacements. History is capped at 16 attempts per operation and the existing byte limits; capacity exhaustion refuses new preparation without deleting evidence. Old v1 stores are not migrated.

**47 plan-store checks and 27 process-crash checks passed** in this update, including history preservation at all three durable interruption boundaries. Earlier unchanged observation/evidence suites contribute 93 previously recorded checks (167 recorded total). These changes have not yet received Claude review. See `REVIEW05-RESPONSE.md` and `results/review05-delta.json`.

F1 remains open: caller assertions are not model-derived authority. The next assembler requirements are in `PLAN-ASSEMBLER-DESIGN.md`; pending relay state remains unknown and execution stays disconnected. Power loss, real reboot, F02-06 and unlock optimization remain unresolved.


## Disconnected plan assembler

`plan-assembler.cjs` now derives context/action from an authenticated selected operation, two offline scans bracketing collection and the decision model. Public methods cannot accept caller-asserted actions or fingerprints. Consumption repeats derivation, requires the same context and action, and rejects plans not issued by that assembler instance. No execution API was connected.

Actual acquisition tests preserve unknown pending state and create no ready plan. Ready-flow unit tests use explicitly replaced acquisition dependencies in a private test-only module, not a production override. Fresh passes: 24 acquisition + 14 stand-in flow + 33 evidence + 60 observation/model = 131. Prior unchanged plan-store/crash checks add 74 recorded passes. See `ASSEMBLER-RESULTS.md` and `PLAN-ASSEMBLER-DESIGN.md`. F1/F2 require combined independent review; live connection and unlock optimization remain blocked.


## Review 06: authoritative source binding and history transitions

The assembler now requires an explicitly registered `pq18-plan-authority.json` under the source root. Registration holds source guard/service and plan-store locks, writes exclusively, and binds both identities and paths. Every assembler acquisition verifies and fingerprints it. Another store cannot be selected for that registered source. Only disposable sources were registered in testing. See PLAN-AUTHORITY.md for clone/rollback exclusions and the still-unreviewed registration-interruption recovery gap.

Commit/recovery now enforce history-prefix and exact-growth invariants. Transaction stage v2 carries the full prior record and has a 128 KiB limit; legacy stages are preserved/refused. 170 fresh checks pass (13 authority, 29 assembler, 14 stand-in flow, 33 evidence, 54 plan-store, 27 process-crash); 60 unchanged earlier observation/model results are not a fresh rerun. Next is disconnected inclusion-retaining journal design (R6-2/R6-4), with execution still disconnected. See REVIEW06-RESPONSE.md.


## Disconnected retained-inclusion journal

Added a separate observation-journal schema and pure transitions retaining the latest checked inclusion through uncertainty/reorg and updating it on checked re-inclusion. The read-only scanner recognizes this format; legacy post-observation selections remain blocked instead of fabricating lost history. No live writer or source migration was added.

167 fresh checks pass: 31 inclusion + 60 observation/model + 33 evidence + 29 assembler + 14 stand-in flow. Earlier unchanged authority/store/crash suites contribute 94 previously recorded passes. See INCLUSION-JOURNAL.md and INCLUSION-RESULTS.md. Independent review and bounded durable persistence/recovery design precede adoption; execution remains disconnected.


## Sealed journal store and roadmap update

Implemented scoped sealed persistence and scanner authentication with a separate research store. Reads/exports block on pending stages; reviewed recovery authenticates before/after records. Stopped locks are quarantined with preserved evidence. 26 store checks and four real process-exit cases pass, alongside 111 affected regressions. See SEALED-JOURNAL-STORE.md, SEALED-JOURNAL-RESULTS.md and ../ROADMAP-STATUS.md. Live adoption, full interruption recovery and independent review remain pending; execution remains disconnected.


## Review 08: authoritative current journal and isolated snapshots

The scanner now resolves each sealed store through source registration and requires snapshots to match its current authenticated record. Research snapshots/registrations are separate from the unchanged legacy journal directory. Unchanged observations no longer consume revisions. 151 relevant checks pass; the full recorded total is 311, including prior results. See REVIEW08-RESPONSE.md and JOURNAL-REGISTRATION.md. Live adoption and execution remain blocked pending review and the remaining gates.

## Review 09 follow-up

The v2 sealed store has a generated identity authenticated in metadata, records and stages, pinned by registration and required by the scanner. Run `node research/pq-18/store-identity-tests.cjs` from the repository root for 13 additional checks. See REVIEW09-RESPONSE.md and the design-only SNAPSHOT-EXPORT-DESIGN.md. No source export writer or migration is implemented.

## Review 10 follow-up

Read-only snapshot classification now supplies specific scanner refusal reasons; only current passes. Run `node research/pq-18/snapshot-classifier-tests.cjs` for 16 checks. See REVIEW10-RESPONSE.md and SNAPSHOT-EXPORT-DESIGN.md for scope and remaining gates. No export writer exists.

## Review 11 follow-up

Scanner refuses any `pq18-export-state` object before inspection and before success. Classifier suite now has 22 checks, including three previously missing cases. JOURNAL-V3-PROPOSAL.md is design-only; no record-format change or export writer. See REVIEW11-RESPONSE.md.

## Review 12 follow-up

The scanner now refuses unknown reserved pq18-* source entries using a bounded root walk, including mixed-case names and symlinks. Classifier suite: 25 checks. Exact-byte ancestry and no-resealing rules remain design-only. See REVIEW12-RESPONSE.md and JOURNAL-V3-PROPOSAL.md.

## Review 13 follow-up

Standalone byte primitives and published vectors are tested by `node research/pq-18/exact-bytes-tests.cjs` (26 checks). They are not integrated into any runtime store/scanner. Classifier suite now has 26 checks including a private-load final root-guard test. See REVIEW13-RESPONSE.md.

## Review 14 follow-up

Run `node research/pq-18/journal-v3-codec-tests.cjs` from the repository root with PQ-01 and PQ-07 dependencies installed. The 35 checks exercise the isolated codec with disposable fixtures. Runtime journals remain v2. See [review response](REVIEW14-RESPONSE.md) for rerun limits and [proposal](JOURNAL-V3-PROPOSAL.md) for scope.

## Review 15 follow-up

Run `node research/pq-18/journal-v3-stage-tests.cjs` and `node research/pq-18/journal-v3-codec-tests.cjs` with PQ-01 and PQ-07 dependencies. The isolated codecs now use distinct authenticated domains and test one in-memory transition. The previous experimental envelopes are incompatible. Runtime storage remains v2. See [review response](REVIEW15-RESPONSE.md).

## Review 16 follow-up

The [stage suite](journal-v3-stage-tests.cjs) now covers four diagnostic outcomes of interrupted installation in memory. Run `node research/pq-18/journal-v3-stage-tests.cjs` from the repository root. No result grants permission to install or clear files. See [review response](REVIEW16-RESPONSE.md).

## Review 17 follow-up

Run `node research/pq-18/journal-v3-stage-tests.cjs` for 58 checks including the [temporary image matrix](JOURNAL-V3-PROPOSAL.md). The new diagnostic treats only explicit null as confirmed temporary absence. No result authorizes file changes. See the [review response](REVIEW17-RESPONSE.md).

## Review 18 follow-up

Run `node research/pq-18/journal-v3-stage-tests.cjs` for 75 checks including stale-review detection. The review compares exact stage, current, temporary and both staged record digests in memory. Unchanged can still mean preserve. See [review response](REVIEW18-RESPONSE.md).

## Review 19 follow-up

Run `node research/pq-18/journal-v3-stage-tests.cjs` for 90 checks including context identity and a one-shot session that holds its own review. The in-memory observer models no real exclusion. See [review response](REVIEW19-RESPONSE.md) and [session contract](JOURNAL-V3-PROPOSAL.md).

## Review 20 follow-up

Run `node research/pq-18/journal-v3-bundle-tests.cjs` for 41 checks of the single-operation [evidence bundle model](JOURNAL-V3-PROPOSAL.md). The new model simulates owner records and hold generations entirely in memory. It has no real locking or recovery authority. See [review response](REVIEW20-RESPONSE.md).

## Review 21 follow-up

From the repository root run `node research/pq-18/journal-v3-inventory-tests.cjs` and `node research/pq-18/journal-v3-bundle-tests.cjs`. The first uses disposable private trees and requires mkfifo. Run as a regular user to exercise permission denial. The second covers nonce-bound simulated confirmations. See the [response](REVIEW21-RESPONSE.md) and [reader contract](JOURNAL-V3-PROPOSAL.md#reader-contract).

## Review 22 follow-up

Run `node research/pq-18/journal-v3-inventory-tests.cjs` from the repository root as a regular user. The suite records timing and inode samples that vary per run. Always pair createDisposable with disposeDisposable in finally. See [review response](REVIEW22-RESPONSE.md).

## Review 23 follow-up

Run `node research/pq-18/journal-v3-inventory-tests.cjs` from the repository root as a regular user. The suite distinguishes direct writes from cooperative writes, reports simulated file modes and records timing trials separately. See the [review response](REVIEW23-RESPONSE.md).

## Review 24 follow-up

Run `node research/pq-18/journal-v3-inventory-tests.cjs` as a regular user from the repository root. Each disposable fixture now owns a sibling lock file. Tests cover child processes and explicit cleanup. See the [review response](REVIEW24-RESPONSE.md).

## Review 25 follow-up

Run `node research/pq-18/journal-v3-inventory-tests.cjs` and `node research/pq-18/journal-v3-bundle-tests.cjs` from the repository root. The disposable bridge requires explicit release in finally. See [review response](REVIEW25-RESPONSE.md) and [MVP exit criteria](../TESTNET-MVP.md).

## Review 26 follow-up

Run `node research/pq-18/local-node-tests.cjs` from the repository root using the existing PQ-01 and PQ-07 dependencies. This driver mutates only a disposable in-process Hardhat network and records read-only diagnoses. See [capabilities](LOCAL-NODE-CAPABILITIES.md), [results](LOCAL-NODE-RESULTS.md) and [review response](REVIEW26-RESPONSE.md).

## Disposable relay history

See [RELAY-LEDGER.md](RELAY-LEDGER.md) for the local EDR ledger, blocked read-only diagnoses and three-process comparison. [Review 27 response](REVIEW27-RESPONSE.md) distinguishes fresh, prior and independent checks.

The [review 28 response](REVIEW28-RESPONSE.md) covers root verification, proof-checked account nonces, a fresh disposable relay and the limits of an in-memory witness. See [Linux results](results/linux-edr-comparison.json) for the associated CI run.

See [review 29](REVIEW29-RESPONSE.md) for the isolated contract driver, signed witness and ambiguous commit tests. The collector now exposes a digest of proved enrollment for verified observations. No runtime execution path consumes these experiments.

[Review 30 response](REVIEW30-RESPONSE.md) covers the signed startup record, witness SIGKILL tests, surviving supervisor trust and coverage failure in the disconnected decision model.

[Review 31 response](REVIEW31-RESPONSE.md) adds a disposable custodian, joint process exits and required coverage. The [PQAI assessment](PQAI-ALIGNMENT.md) tracks both Hegotá parameter sets separately from the existing contract.
