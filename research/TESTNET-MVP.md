# Phil testnet MVP roadmap

December 16, 2026. This is the delivery plan for a test-only wallet. The first demo uses a fresh account, three disposable signers, two distinct approvals, a public native test ETH transfer and a CLI. A public network, provider and funding budget have yet to be selected. This plan authorizes no deployment. Token UX, privacy, alternative signatures and mainnet migration are separate workstreams.

## Build on existing work

Use the [offline replay](replay/README.md) to review the transaction experience without spending funds. The [local activity view](activity/README.md) now reads fresh PQ-10 snapshots for three unsigned requests. The [setup rehearsal](activity/README.md) checks three disposable stores, explains the two-key rule and models loss of any one signer. Home now brings balances, draft review and signer availability together. The same practice scenario follows the user through Send, Requests, Signers and Recovery. The [Send preview](activity/README.md#send-preview-boundaries) calculates custom amounts and fees locally. After signer cleanup, [custom unsigned review](activity/README.md#local-unsigned-proof-review) checks the selected transfer against fresh local proofs and the contract digest. This trusts the disposable lab checkpoint. The [two-of-three rehearsal](activity/README.md#two-of-three-rehearsal) shows one checked request to two role selections on the same screen. Independent device review and actual approval of custom Send requests remain open. It previews successful balance changes and explains competing approvals. The example roles share one host. [Activity](activity/README.md#recorded-activity) separates the current unsigned session from 21 historical observations, including a lost reply and a revocation reversed by a simulated rollback. Next, check whether a new user can distinguish lost access from a lost reply and a missing receipt without technical assistance. Keep signing, approvals and recovery authority outside the viewer.

A separate [fixed transfer](activity/README.md#fixed-transfer) now runs the full PQ-10 test payment with two automatic SLH-DSA signatures, simulation, local submission, receipt reconciliation and balance checks. The [guided launcher](activity/README.md#guided-transfer) instead waits for two separate terminal signing decisions and a final local submission decision. Both modes use a fixed test payment. The browser only observes progress. Custom Send requests and independent device approvals remain outside the exercise. This does not close the public testnet gates.

The [phone replacement rehearsal](activity/README.md#replace-one-phone) now follows a funded local account through a change of one key. It checks retirement and balance continuity with a simulated delay. Next, check whether users understand when the missing key stops working and why losing two signers is different. Physical custody and public testnet use remain open.

Before adding a new implementation or test suite, identify the decision it will change. Reuse existing Phil workflows, maintained libraries and versioned upstream Ethereum fixtures where their assumptions fit. Check the integration points Phil owns, especially two distinct approvals, interrupted delivery and restored access. Repeat prior work when behavior, dependencies or trust assumptions change, or when independent evidence is missing. Preserve the release gates below.

## What the repository demonstrates

| Evidence | Demonstrated | Still missing |
|---|---|---|
| [PQ-06](pq-06/RESULTS.md) and [PQ-16](pq-16/RESULTS.md) | Local EVM transfers. The PQ-16 coordinator soak reports 105 ETH/token transfers and 210 SLH-DSA approvals. | Public testnet feasibility. The earlier 3,282,502 gas ETH sample is a single observation, with no worst-case guarantee. |
| [PQ-17](pq-17/README.md) and [reorg design](pq-18/REORG-DESIGN.md) | Local journals, signer floors, owner checks and recovery tools. | A disappeared receipt can block submission. Inclusion, relay nonce use and authorization invalidation have different meanings. |
| [Collector](pq-18/observe.cjs) and [assembler](pq-18/PLAN-ASSEMBLER-DESIGN.md) | Read-only proofs and model decisions. The assembler derives context and retains attempts. | Collector requires chain 31337, trusts local headers, observes receipts and always returns unknown pending state. No real ready path. |
| [Storage and export](pq-18/SNAPSHOT-EXPORT-DESIGN.md) | Sealed v2 journal, registered snapshot checks, standalone v3 codec and fixture diagnostics. | No export writer, adopted v3 session or complete recovery dispatcher. No migration from incomplete history. |
| [Review 25 response](pq-18/REVIEW25-RESPONSE.md) | Disposable checks over observation, decision and release. | No runtime lease. A test-only callback or sibling file cannot confer execution authority. |

## Milestone A — finish disconnected PQ-18

Exit requires every row below to pass against one identified revision with a reproducible command, expected refusal cases and independent review. Mark a row complete only when its evidence is recorded. The checklist stays open even if regression counts increase.

| Gate | Acceptance evidence required | Status |
|---|---|---|
| A1. Recovery evidence | Verify the disposable hold checkpoint on both platforms. Demonstrate fail-closed loss, preserving replacements and interrupted cleanup. Record same-tick and direct-writer limits. Specify a runtime ownership protocol separately. | Disposable checks complete on Mac and Linux. Reader frozen. Runtime ownership separate |
| A2. Chain observations | On a real disposable local node collect a stable named head, genesis, code bindings, state proofs, receipts and signer ancestry. Exercise reorganized, behind, pruned, stale, unavailable and conflicting views. Record trust assumptions and bounded retries. No consent from a missing receipt. | Local EDR proofs and reorg traces recorded. Real local enrollment plus separate injected controls. Linux CI matched Mac. Independent EDR rerun pending |
| A3. Pending and account dependencies | Specify what the selected provider can establish for each relay nonce and every lower predecessor. Exercise occupied, replaced, missing, competing and ambiguous operations. Block on unknown or incomplete coverage. Demonstrate one genuinely supported non-synthetic review path and all refusal cases without executing. | Proved enrollment, signed startup and joint restart diagnostics with surviving lab custodian. No supported positive path |
| A4. Authorization and plans | Verify embedded signatures and original bytes against enrolled keys and domain. Exercise all signer pairs, conflicting floors and revocation latches. Internally derive and rederive action and context on consume (F1). Preserve consumed attempts across replacement, interruption and capacity refusal (F2). Reject external assertions, duplicate consumption and stale confirmations. | Partial, F1 and F2 open |
| A5. Authoritative storage | Version-gate new sources. Specify limits, domain separation, current-only snapshots and exact parent proof. Resolve the proposed 2 MiB export limit before any writer. Exercise one reviewed recovery route for registration, journaling and export, including torn writes, interrupted recovery, orphan locks, exhaustion and superseded stages. Refuse legacy ambiguity and preserve evidence. | Design and partial fixtures |
| A6. Reorg rehearsal | With no transaction authority, reproduce inclusion, disappearance, re-inclusion, outer revert, relay replacement, retry, revocation and permanent uncertainty. Show the account-wide block or exact permitted recommendation after restart. Prove no floor regression, double consumption or silent cleanup. Record residual rollback and custody assumptions. | Open |

The [combined A2/A3 results](pq-18/LOCAL-NODE-RESULTS.md) show why matching pending and mined counts are insufficient. The driver uses a fresh local chain with dummy enrollment. The collector now commits proved enrollment values internally.

The [relay experiment](pq-18/REVIEW31-RESPONSE.md) preserves intent across supervisor, witness and writer exits. **Next A3 work** must address authentic enrollment, loss of the custodian itself and nonzero account history. A lab pool observation cannot establish network-wide absence.

**Parallel compatibility work before B.** Use the [PQAI matrix](pq-18/PQAI-ALIGNMENT.md) to compare versioned vectors and unaggregated cost. Record which path can support two approvals, replay protection, rotation and account continuity. Require positive evidence for any native option. Keep the existing contract as a separately evaluated test-only candidate. No public launch depends on a projected gas increase or draft aggregation savings.

Review that packet as a whole. In parallel with planning the remaining gates, freeze the fixture reader except for reproducible correctness, preservation or isolation problems. Review A4–A6 as cohesive changes before any execution connection. Unlock reconciliation optimization stays deferred.

## Milestone B — first usable testnet transfer

1. After A, independently review a separate local execution bridge. Hold a source lease through final evidence checks, attempt persistence and submission. Test exact-byte retries, separately authorized revocation, competing submissions, failure and process restart at every durable boundary. Require an observed safe resolution or a documented explicit block. Close F1, F2 and F02-06 with evidence before public testnet use.
2. Choose one test network and provider. Pin chain ID, genesis, account, verifier and profile in a new enrollment. Prove wrong-network refusal, provider capabilities and finality policy. Measure transaction size, verification and deployment gas, maximum fee exposure and failure costs. Stop if network limits or an approved test budget cannot be met.
3. With separate authorization for deployment and spending test funds, create a new three-signer test wallet. Display its address and balance, receive test ETH, enter recipient and amount, review exact fees and expiry, collect two independent approvals, submit once and verify receipt, event, balances and wallet nonce. One signer or duplicate signers must fail. No mainnet credentials or real funds.
4. Restart during an uncertain submission. Reconcile without duplicate spend. Show the operator whether to wait, seek new review or stop. A controlled local reorg rehearsal is separate evidence from a testnet receipt. Publish sanitized commands, network identity, gas, transaction reference, outcome and remaining limits.

**Demo acceptance** requires a repeatable CLI walk-through from new wallet through receipt and restart, a documented failure walk-through and independent reproduction. A successful transaction alone cannot pass.

## Milestones C and D

Private beta adds an operator interface, fee warnings, backup and restore drills, device replacement and documented support procedures with fresh test wallets. Production consideration requires separate-device custody, physical interruption and reboot tests, rollback and malicious-holder policy, independent cryptographic and implementation audits, reviewed operational recovery and a separate release decision. No dates or completion percentages follow from suite counts.
