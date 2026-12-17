# A3 disposable relay experiment

The question is whether one local relay can account for every nonce since a named starting block. This packet only diagnoses reasons to stop. Every result is blocked, pendingRelay stays unknown and executable stays false. No result drives the assembler, a wallet or a retry.

## Trust and persistence

The original relay-tests.cjs experiment sets nonce 3 and synthetic enrollment on an isolated Hardhat chain 31337. Its test transactions carry zero value and an operation digest to a dummy account that always reverts. The driver deliberately submits a foreign candidate outside the ledger to exercise detection. No external RPC, funded key or Phil signature is needed.

relay-ledger.cjs accepts a collected starting proof for creation. The header binds chain, genesis, account, relay, starting height, hash and first unconsumed nonce. The private temporary directory represents one administrative domain. One exclusive writer file per relay holds a random nonce. A second writer or abandoned lock stops opening. Restart tests hand a trusted header to a fresh process after clean close. Reopen requires a witness. The header binds state root and the proved enrollment commitment described in [review 29](REVIEW29-RESPONSE.md). There is no durable independent enrollment or global exclusion across directories.

Before normal test submission the driver records the exact signed type-2 bytes. The writer checks signature-derived sender, destination, nonce continuity, value, chain, operation commitment, gas and fee fields. A replacement must name the immediately preceding hash at that nonce, preserve the operation and increase both fee caps. Attempts start unknown. Observed receipts append separately. They remain observations even if the branch disappears.

Each numbered record links to SHA-256 of the previous exact bytes. Exclusive creation, file and directory sync precede appending and syncing a separate 32-byte digest per record. A full reread must agree before return. Missing, extra, partial or inconsistent records stop inspection. Capacity is 64 events plus header, 4096 bytes per record. No automatic repair or lock reclamation. The private lab deletes its own tree after the experiment. Signed test bytes stay in that tree and are excluded from reports.

## Fresh key and witness model

The second experiment starts a separate relay at proved nonce zero. relay-lab.cjs generates a disposable key in a closure and restricts the transaction to the fixed dummy revert account, zero value and operation-digest calldata. It persists the unsigned reservation before signing, then persists and rereads the exact signed attempt before returning it to the test driver. A failed record write returns no signed result. The driver alone controls submission. No key is exported. The earlier low-level writer remains available for replacement, foreign and malformed-history controls. The closure does not simulate separate hardware or constrain a compromised process.

The closure remembers the original header and latest digest across writer close and reopen. Every snapshot in this experiment checks against that memory. Advancing requires the prior digest. Replacing a whole directory or truncating both records and commits disagrees with the remembered tip. This model ends at process exit. It supplies neither a durable external witness nor a trusted handoff to another process. Independent restart and rollback protection remain open. Do not infer key loss recovery from the separate low-level child reopen checks.

### Contract experiment with a surviving supervisor

[Review 30 response](REVIEW30-RESPONSE.md) documents the signed startup record and witness restart. The contract experiment uses a separate authority and witness role. Its supervisor retains the authority pin and latest acknowledged receipt beyond writer and witness exits. Empty reconciliation results carry an explicit coverage failure that blocks before predecessor logic. Nonzero starting control or spend nonces remain unsupported.

### Interrupted holds

Validation failure after exclusive creation or append failure can leave a writer file. Its presence blocks opening. It cannot distinguish a live holder, abandoned writer or failed validation. An interrupted reservation also blocks normal progress. Do not reclaim based on age, PID or absence of a reply. A future recovery design must establish exclusive ownership and prior holder termination, compare a separately trusted header and tip against exact history, preserve ambiguous signed attempts and require explicit confirmation for any change. There is no recovery command. Only the driver removes its isolated temporary fixtures.

## Read-only reconciliation

relay-reconcile.cjs checks provenance, current proof scope, chain, genesis, anchor, numbered parent links, latest head at both ends and ledger tip. From the anchor it accounts for each consumed relay nonce against full block transactions and canonical receipts. It compares known candidates with decoded signed fields, samples the local pending list twice and inspects every nonce from the proof-derived next nonce through the requested target.

relay-roots.cjs reconstructs the Osaka header hash and rebuilds transaction and receipt tries using RLP-encoded transaction indices for each subsequent block. The lab accepts type 2 with empty access lists and an address destination. Unsupported shapes block. Sender and transaction hash derive from re-encoded signed bytes. Receipt commitments cover status, cumulative gas, bloom and logs with a type prefix. Block and index metadata are checked separately. A recorded receipt requires both the matching collector observation and a single-use review bound to that reader and ledger tip.

The account code, EVM account nonce and all ten enrollment slots are proved at the anchor, head and intervening heights on a complete scan. Control and spend nonces must stay zero in this revert-only fixture. A changed head nonce stops early. Debug storage changes in EDR may invalidate historical proofs. These are injected controls. Real successful spend and control transitions still need enrolled history. Reconciliation feeds unknown pending status and unresolved predecessors to the existing decision function in synthetic tests. Orphaned predecessors wait. No new action is available.

| Observation | Diagnostic examples |
|---|---|
| Broken coverage, changed evidence or conflicting candidates | window_unavailable, anchor_conflict, consumption_unverified, head_changed, ledger_changed, pool_changed, competing_candidates, evidence_unavailable |
| Unknown use of relay anywhere in the observed range or pool | foreign_consumption, foreign_candidate |
| Missing lower history or occupied predecessors | predecessor_unknown, predecessor_busy |
| A recorded higher operation remains unresolved | other_attempt_busy |
| Previous inclusion lost, even if absent from the pool | orphaned_pending |
| No outcome or an older replacement remains visible | outcome_unknown, superseded_candidate |
| Account nonce drift or interrupted signing | account_start_unknown, account_nonce_changed, signature_incomplete |
| Target missing or visible | target_unrecorded, local_pending |

An account reason may take precedence over individual rows. The window covers 32 nonce positions from the anchor and up to 32 subsequent blocks, with 256 entries per block or pool. Defaults are 1500 ms per request and 5000 ms across reconciliation. The restricted read wrapper forwards the signal and checks it on both sides. Native EDR send has no cancellation hook here. The hanging transport test is cooperative and simulated. Arbitrary providers may continue work. Synchronous decoding and filesystem operations cannot be preempted. Initial proof collection has its own limits.

## What remains unproved

A local node can omit transactions. Header honesty, global pool absence, finality and public fees remain unproved. Two reads can miss intervening changes. The hash chain and commit file cannot resist coordinated truncation, malicious rewriting or whole-store rollback. The fixture assumes cooperative writers and a trusted driver. The ledger cannot enforce that a caller records every submission or uses a fresh observation. File sync and child exits do not establish physical durability. Real adoption needs authenticated authority and history, key exclusivity, bounded recovery, account-wide intent and nonce checks and independent review. Even full local coverage could establish at most no known outstanding local attempt.

## Reproduce

In a fresh disposable clone from repository root, use Node 22.14.0 and the platform's own native EDR package. The suites refresh local result files.

    npm ci --prefix research/pq-01 --include=optional --ignore-scripts --no-audit --no-fund
    npm ci --prefix research/pq-07 --include=optional --ignore-scripts --no-audit --no-fund
    node research/pq-18/edr-compare.cjs --check

Each of three iterations launches fresh processes for 29 local-node, 76 relay and 42 contract and restart checks. The new driver uses real research bytecode and separate writer processes. Earlier injected-state controls remain in the other suites. The comparison includes check names, original traces and pool matrix excluding variable heads, all sanitized relay traces and the ordered enrollment/restart checks. See results/edr-comparison.json. The original diagnostic remains a fixed three-slot experiment.

## Supervisor loss experiment

Run `node research/pq-18/relay-custodian-tests.cjs` from a disposable clone with just Node. This uses a restricted writer for record zero and one fixed unsigned reservation. A separate Ed25519 custodian signs a bounded append-only event chain. The first entry binds the startup pin, paths and signed zero checkpoint. The next entry records intent before the ledger write. The witness requires a controller signature bound to startup, previous acknowledgement and next tip. The supervisor treats the reply as provisional until the custodian checks both files and co-signs it. A fresh supervisor challenges the surviving custodian and verifies the signed history with its public key.

| Last completed boundary before killing supervisor, witness and writer | New supervisor |
|---|---|
| Zero or co-recorded receipt | resume_blocked |
| Intent, ledger, witness persistence or provisional reply | uncertain_forward |
| Both local histories restored after receipt | rollback_suspected |
| Both restored before receipt but after intent | uncertain_forward |
| Another enrollment on occupied custodian | prior_enrollment_exists |
| Different stored binding | bootstrap_mismatch |
| Key observed missing, including subsequent key restoration | witness_lost |

All labels block. The key-loss event is appended on observation by the custodian. A transient loss between observations can escape detection. The harness routes private IPC and keeps the custodian alive. Its key and remembered head are volatile. Loss of that process, a compromised same-user host, fabricated initial evidence, simultaneous rollback of all trust anchors and physical durability remain unresolved. No automatic repair, signing of wallet transactions, retry or release follows. The earlier supervisor-only rollback control remains for comparison.
