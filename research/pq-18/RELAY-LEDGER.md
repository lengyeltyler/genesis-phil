# A3 disposable relay experiment

The question is whether one local relay can account for every nonce since a named starting block. This packet only diagnoses reasons to stop. Every result is blocked, pendingRelay stays unknown and executable stays false. No result drives the assembler, a wallet or a retry.

## Trust and persistence

Only relay-tests.cjs constructs a fresh relay for this experiment. It sets nonce 3 and synthetic enrollment on an isolated Hardhat chain 31337. Its test transactions carry zero value and an operation digest to a dummy account that always reverts. The driver deliberately submits a foreign candidate outside the ledger to exercise detection. No external RPC, funded key or Phil signature is needed.

relay-ledger.cjs accepts a collected starting proof for creation. The header binds chain, genesis, account, relay, starting height, hash and first unconsumed nonce. The private temporary directory represents one administrative domain. One exclusive writer file per relay holds a random nonce. A second writer or abandoned lock stops opening. Restart tests hand a trusted header to a fresh process after clean close. The header on reopen is supplied by the lab. There is no durable independent enrollment or global exclusion across directories.

Before normal test submission the driver records the exact signed type-2 bytes. The writer checks signature-derived sender, destination, nonce continuity, value, chain, operation commitment, gas and fee fields. A replacement must name the immediately preceding hash at that nonce, preserve the operation and increase both fee caps. Attempts start unknown. Observed receipts append separately. They remain observations even if the branch disappears.

Each numbered record links to SHA-256 of the previous exact bytes. Exclusive creation, file and directory sync precede appending and syncing a separate 32-byte digest per record. A full reread must agree before return. Missing, extra, partial or inconsistent records stop inspection. Capacity is 64 events plus header, 4096 bytes per record. No automatic repair or lock reclamation. The private lab deletes its own tree after the experiment. Signed test bytes stay in that tree and are excluded from reports.

## Read-only reconciliation

relay-reconcile.cjs checks provenance, current proof scope, chain, genesis, anchor, numbered parent links, latest head at both ends and ledger tip. From the anchor it accounts for each consumed relay nonce against full block transactions and canonical receipts. It compares known candidates with decoded signed fields, samples the local pending list twice and inspects every nonce from the proof-derived next nonce through the requested target.

| Observation | Diagnostic examples |
|---|---|
| Broken coverage, changed evidence or conflicting candidates | window_unavailable, anchor_conflict, consumption_unverified, head_changed, ledger_changed, pool_changed, competing_candidates, evidence_unavailable |
| Unknown use of relay anywhere in the observed range or pool | foreign_consumption, foreign_candidate |
| Missing lower history or occupied predecessors | predecessor_unknown, predecessor_busy |
| A recorded higher operation remains unresolved | other_attempt_busy |
| Previous inclusion lost, even if absent from the pool | orphaned_pending |
| No outcome or an older replacement remains visible | outcome_unknown, superseded_candidate |
| Target missing or visible | target_unrecorded, local_pending |

An account reason may take precedence over individual rows. The window covers 32 nonce positions from the anchor and up to 32 subsequent blocks, with 256 entries per block or pool. Defaults are 1500 ms per request and 5000 ms across reconciliation. Timeouts signal abort. Arbitrary providers may continue work. Synchronous decoding and filesystem operations cannot be preempted. Initial proof collection has its own limits.

## What remains unproved

A local node can omit transactions. Header and receipt honesty, global pool absence, finality and public fees remain unproved. Two reads can miss intervening changes. The hash chain and commit file cannot resist coordinated truncation, malicious rewriting or whole-store rollback. The fixture assumes cooperative writers and a trusted driver. The ledger cannot enforce that a caller records every submission or uses a fresh observation. File sync and child exits do not establish physical durability. Real adoption needs authenticated authority and history, key exclusivity, bounded recovery, account-wide intent and nonce checks and independent review. Even full local coverage could establish at most no known outstanding local attempt.

## Reproduce

In a fresh disposable clone from repository root, use Node 22.14.0 and the platform's own native EDR package. The suites refresh local result files.

    npm ci --prefix research/pq-01 --include=optional --ignore-scripts --no-audit --no-fund
    npm ci --prefix research/pq-07 --include=optional --ignore-scripts --no-audit --no-fund
    node research/pq-18/edr-compare.cjs --check

Each of three iterations launches separate processes for the original 29 and new 41 checks. The comparison includes check names, original traces and pool matrix excluding variable heads, and all sanitized relay traces. See results/edr-comparison.json. The original diagnostic remains a fixed three-slot experiment.
