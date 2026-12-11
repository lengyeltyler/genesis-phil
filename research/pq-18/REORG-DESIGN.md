# PQ-18: reorg handling decision

Status: proposed implementation contract, defined by Codex December 10, 2026. Documentation only; no executable behavior changed. Applies to the disposable local Phil research account. Claude reviewed the initial design in review 04. The revision below is Codex’s response and has not yet been reviewed by Claude. F02-06 remains open until implementation and validation.

## Revision precedence

The review-04 resolution below supersedes conflicting details in the initial tables. It is the implementation contract; the original rationale remains for context. No executable behavior has changed.

## Decision

Replace the permanent `reorged` dead end with an explicit, evidence-bound resolution review. Keep historical inclusion, current chain observation, wallet authorization validity and permitted action separate. Never equate a missing receipt, an elapsed request window, or consumption of a relay nonce with cancellation of the wallet authorization. Never lower a signer floor or restore old signer files to regain availability.

Locally included operations remain provisional. No number of local blocks creates Ethereum finality. The local adapter has no finality authority. A production finality adapter and its trust policy are a separate prerequisite; an RPC label alone is not that policy.

## Grounding in the current source

- `pq-17/journal.cjs`, `reconcileUnlocked`: a disappeared receipt after prior inclusion sets `reorged`; a later valid receipt can restore inclusion. Current reconciliation discards the old receipt and always rewrites the journal.
- `broadcastUnlocked`: exact-byte retry accepts only `submission_unknown`. It checks relay nonce and simulates, but successive reads use unpinned `latest` state.
- `pq-17/workflow.cjs`, `submit`: any `reorged` operation blocks every new submission, including revocations. Unlock reconciles every journal.
- `pq-17/signer.cjs`: verified epoch/nonce floors and checkpoint monotonicity survive restart; a proof below the floor is refused. Pruned intent history cannot be recreated from a receipt.
- `pq-16/records.cjs`: local inclusion allows storage compaction, but the signed raw transaction stays in its journal. Storage compaction is not finality or permission to forget an authorization.
- `pq-06/TransferStudy.sol`: successful transfer and inner asset failure both consume spending nonce; outer transaction revert does not. Fee failure reverts both asset effects and spending nonce.
- `pq-09/TransferRevokeStudy.sol`: successful revocation consumes spending nonce. Merely signing it does not cancel a previously signed transfer.

## Evidence required for a resolution

Collect a coherent observation at a named block H: chain ID and genesis binding; H's hash, number, timestamp and state root; pinned account/verifier/profile and applicable token binding; account epoch, keys/configuration, spending nonce and pending control state; relay account nonce; the original transaction and receipt if available; original journal hash; and relevant signer floors, retained intents and revocation latches.

Account-state and relay-nonce evidence must be verified against H's state root under the declared local checkpoint trust model. Existing RPC receipt/log checks remain provider observations: state proofs do not authenticate receipt inclusion. A public-chain receipt-inclusion/finality verifier is outside this milestone.

Use block-hash-bound reads where the adapter supports them. Otherwise bracket number-bound reads with matching block hashes and verify proofs against the captured root; a mismatch requires a fresh observation. Bound the collection to three attempts, then return `observation_unavailable` without signing or broadcasting. This detects ordinary inconsistent observations; it is not protection from a dishonest checkpoint publisher or RPC server.

Preserve the previous verified local inclusion when a receipt disappears. A null receipt alone means `missing_after_observation`, not proven orphaning. Check the previously recorded inclusion block's canonical hash. Missing historical data or RPC errors mean unavailable/uncertain, not proof of a reorg. The same transaction re-included in another block is a new inclusion observation, not a second payment.

## Proposed state model

These are new design fields, not values to inject into today's strict journal schema.

| Dimension | Values and meaning |
| --- | --- |
| Current observation | `not_observed`, `included_success_local`, `included_asset_failed_local`, `included_reverted_local`, `missing_after_observation`, `orphaned_local`, `observation_unavailable` |
| Last inclusion | Last verified local receipt/block and outcome, preserved across disappearance |
| Authorization at H | `current`, `consumed_at_H`, `configuration_changed_at_H`, `outside_window_at_H`, `unknown` |
| Recovery restriction | `none`, `signer_floor_conflict`, `checkpoint_conflict`, `intent_evidence_incomplete`, `relay_conflict`, `binding_mismatch`, `observation_unavailable` |
| Proposed action | `wait`, `review_exact_retry`, `review_revocation`, `release_submission_gate_at_H`, `blocked` |

All conclusions ending in `_at_H` expire when the relevant state changes. Historical outcomes stay historical. The UI must not say “cancelled,” “final,” or “payment failed permanently” based on these local observations.

## Resolution table

Apply binding, evidence and signer restrictions first. “Wallet current” means the signed epoch/configuration and spending nonce match H, not merely that one integer matches. “Relay current” means its confirmed account nonce at H equals the outer signed transaction nonce.

| Evidence | Decision |
| --- | --- |
| Valid matching receipt on current branch, including re-inclusion | Record its local outcome. No retry. Reassess dependent operations if a prior inclusion changed. |
| RPC failure, conflicting observations, missing proof, changed deployment/profile | Block dependent state-changing actions. Preserve last evidence. Allow read-only diagnosis and a new observation attempt. |
| Current state below any required signer floor, or incompatible retained checkpoint | Block new signing and automatic retry for this recovery scope. Do not roll back signer files, mine blocks merely to mask the conflict, or recreate keys. Later independently justified compatible evidence may unblock; otherwise this is an explicit availability blocker. |
| Original receipt orphaned; wallet current; relay current; request in window; complete retained intent evidence; no revocation latch | Offer exact-byte retry after review, fresh preflight and explicit confirmation. |
| Original transfer has any applicable revocation latch or unresolved cancellation intent | Do not offer transfer retry. Offer a separately reviewed revocation only if all normal signer, chain and relay preconditions hold. Previously published transfer signatures may still execute. |
| Wallet nonce has advanced in the same epoch, or current configuration/epoch invalidates this envelope | Mark authorization invalid at H. Do not infer which operation consumed it or claim this transfer succeeded. The old row may cease blocking unrelated current-state work after the release-gate checks below. Preserve it for revalidation. |
| Relay nonce advanced but wallet authorization remains current | Old raw relay transaction is unusable on this branch; wallet signatures may remain usable through another outer transaction. Do not label authorization cancelled. No automatic new transfer envelope. A fresh revocation can be reviewed using the current relay nonce if signing is permitted. |
| Relay nonce lower than original outer nonce | Relay gap: wait/reconcile predecessors. No automatic gap-filling, nonce reassignment or replacement transaction. |
| Pending relay activity is inconsistent or its identity cannot be established | Relay conflict: stop automatic submission. Pending counts are scheduling hints, not proof that a nonce is consumed or that a transaction is absent everywhere. |
| Request outside its window at H | Do not retry it or silently extend its window. Expiry does not consume spending nonce, clear signer intent or permanently establish safety across another reorg. A new revocation window needs normal quorum review. |

The receipt outcomes remain distinct: outer revert consumes the relay nonce but leaves the wallet spending nonce unchanged; inner asset failure consumes both. Always check current state rather than deriving present nonce solely from the old event.

## Exact retry and revocation

Exact retry is a user-requested resend of the identical persisted raw transaction/hash. No changed calldata, fee, outer nonce, signature, validity window or recipient. Revalidate the journal and complete retained authorization evidence, including both signing slots and revocation intent, before offering it. If compaction has removed evidence needed to rule out a conflicting/revoked intent, return `intent_evidence_incomplete`; do not infer consent from the raw transaction alone.

Use a one-use reviewed plan bound to session, operation, journal revision/hash, original transaction hash, observation H, signer-state revisions and proposed action. Persist the plan before presenting confirmation. On execution, hold the coordinator operation gate and journal action lock in the existing lock order; revalidate the exact plan and collect fresh evidence. If H or any bound state changed, expire the plan and request review of a new one. Preflight is not a guarantee that the chain will remain unchanged after submission.

Persist the attempt as submission-uncertain before sending. A timeout or lost reply remains uncertain. Restart must inspect the known hash; it must not silently resend. Plans are invalid after restart and need fresh review. Retrying after a restart still requires a new explicit confirmation.

Revocation is a new two-of-three authorization at the current proven nonce, preserving the existing signing rules and latch. It may be prepared even while the old operation is unresolved, but it cannot bypass a floor conflict, ambiguous relay occupancy or an unresolved predecessor. Never clear a revocation latch or discard the conflicting transfer intent as part of recovery. Only the existing proof-derived floor mechanism may prune consumed history. A checked revocation inclusion is still local and provisional. A transfer may execute before a revocation. Fee replacement, another relay and automatic transaction cancellation are deferred designs, so some relay-conflict cases remain blocked in this milestone.

## Account-wide action gate

Remove the unconditional “any reorged row blocks everything” rule only after replacing it with this gate. Before new signing, submission, retry or revocation, take a fresh coherent account observation and inspect all authorization records relevant to the current epoch/nonce, all unresolved relay predecessors, and every historical observation whose branch change could invalidate the cached dependency index. Keep old records even when they no longer block at H.

Release an old journal's submission block only when checked evidence shows its authorization cannot execute at H, or the same transaction has a current valid inclusion. Release is not deletion, archival finality or permission to sign a different transfer at a nonce whose original intent still exists. The normal signer checks remain authoritative.

Use two explicit action lanes: ordinary new spending requires the release gate; a narrowly scoped recovery action may retry the same envelope or submit the reviewed revocation while the original authorization remains current. The recovery lane checks the resolution table directly and must not call the old blanket submission gate. For revocation, the old raw relay nonce must already be consumed, or the next relay nonce must be demonstrably free within the declared single-coordinator model with no known pending predecessor. If a replacement would be needed, refuse it in this milestone. Recovery permission applies only to the reviewed action, never to an unrelated transfer.

Any chain regression or new branch invalidates the release decision and dependent cached conclusions. Changes to keys, pending control state or a nonce affect related prepared/partially signed operations too: re-review them, do not rewrite their signed requests. Epoch changes not supported by current enrollment remain an explicit compatibility blocker.

## Persistence and unlock optimization boundary

Introduce a new versioned journal/observation representation; leave PQ-17 readers and evidence untouched. A migration must validate the original raw transaction, binding and request, preserve original bytes and be crash-resumable. Do not silently reinterpret old state strings or bulk-delete old locks.

Keep immutable submission facts separate from mutable observations. Bound observation storage per operation: retain first inclusion, last inclusion, current observation, one pending resolution plan and counters; do not append unlimited block-by-block history. Design acceptance limits: observation/plan metadata <=64 KiB, original journal <=2 MiB, operation <=256 KiB and collection <=10,000. Reaching a cap refuses the update while preserving prior readable evidence. State proofs are checked during collection; retained proof digests are references, not substitutes for fresh verification.

Unlock optimization is explicitly deferred. First implement and test the action gate and recovery state model. Then allow:

1. Separate read-only opening from online readiness; cached status must display its observation block and “not refreshed.” RPC failure may leave history readable, but signing/submission remain unavailable.
2. Avoid journal writes when semantic state/evidence has not changed. Operational check timestamps need not rewrite immutable transaction artifacts.
3. Reconcile active records eagerly and historical records incrementally, with a bounded cursor. While dependency scanning is incomplete, state-changing readiness remains blocked. A cached index is rebuildable from authoritative records and must not conceal omitted journals.
4. Revalidate relevant branch ancestry/dependencies before actions; if ancestry is unavailable or history exceeds the configured work budget, pause for continued reconciliation rather than skipping checks.

Never optimize by simply skipping `confirmed_local`, `confirmed_failed_local` or `reverted_local`. Today's compaction “terminal” set is a storage rule only.

## Required validation before F02-06 closure

Use deterministic model fixtures and ordinary disposable local-chain lifecycle tests. These are acceptance scenarios, not results already obtained.

| Scenario | Required result |
| --- | --- |
| Unchanged included transaction | No retry; repeated reconciliation need not rewrite identical evidence. |
| Same raw transaction re-included in another block | New local inclusion; preserve historical inclusion; no duplicate logical payment record. |
| Missing receipt but original block still canonical, or history unavailable | Uncertain/provider-data status; no invented cancellation or proven reorg. |
| Orphaned transaction, both nonces current, window valid | Reviewed exact-byte retry only, same hash, no new wallet signature. |
| Wallet nonce consumed elsewhere; relay nonce either current or advanced | Original authorization invalid at H; no claim original transfer succeeded; scoped gate release only. |
| Relay nonce consumed, wallet nonce unchanged | Distinct relay conflict; no false cancellation; separately reviewed revocation if otherwise permitted. |
| Asset failure versus outer revert | Correct distinct wallet-nonce consequences. |
| Revocation latch, signed-only transfer or partial approval | No transfer retry or conflicting new transfer; preserve prior intent. |
| Expired request or changed configuration | No silent renewal, repackaging or algorithm change. |
| Chain below signer floor; checkpoint conflict; intent evidence pruned | Explicit blocked state, byte-preserved signer floor/history. |
| New branch invalidates earlier gate release | Gate re-closes; cached local completion cannot authorize new action. |
| Plan changes, concurrent requests or process interruption | Stale plan refused; at most one action; restart reconciles without automatic send. |
| RPC changes between reads / timeout / lost send response | Bounded retry or uncertainty; preserve original transaction and last observation. |
| Migration or metadata capacity interruption | Original evidence remains readable; partial migration never grants action readiness. |

Implementation order: versioned observation model and consistent state collection; scoped action gate; review/execute recovery commands; restart/persistence validation; only then unlock optimization. Do not claim all reorgs recoverable: deep regressions below pruned signer floors and unresolved relay conflicts remain deliberate blockers requiring additional design.

## Attribution and review request

Claude review 02 identified F02-06 and proposed explicit retry/abandonment handling. Claude review 03 identified P16-02's unlock cost. This design refines those proposals: consuming a relay nonce is not cancellation of the signed wallet envelope, local completion is not finality, and signer pruning limits recovery. Ask Claude to review these decisions before implementation, especially floor-conflict availability, retained cancellation evidence and scoped gate invalidation. No new Claude feedback is claimed here.


## Review-04 resolution: ordered rules and implementation prerequisites

Attribution: Claude's static design review is `../pq-review-claude-04/PQ18-DESIGN-REVIEW.md`. Accepted corrections are requirements, not tested behavior. The qualifications below are Codex decisions.

### Observation and ancestry (C1)

Recovery collection must never call `fresh()` or `evm_mine`. Capture one existing H; use the same verified state source for ordinary submission and recovery relay-nonce decisions. Inspect each required signer's retained checkpoint before updating it. If its height exceeds H, block with checkpoint regression. Otherwise require the canonical hash at the saved height to match the retained hash and establish that H descends from that checkpoint within the adapter's trust model. A taller branch does not clear a conflict. Missing ancestry data is unavailable, not compatible. Preserve the conflicting checkpoint; no automatic re-anchoring.

The next signer version needs an explicit ancestry-evidence interface and matching enforcement; a coordinator-side check alone does not give an offline signer branch awareness. Define that interface before connecting a new recovery action to signing. Independent mainnet header/finality verification is still absent.

### Deterministic action ordering (C2, C3, C7, C8)

First record any valid inclusion evidence without discarding the previous inclusion. Separately evaluate action eligibility in this order; the first applicable restriction controls permission:

1. Invalid binding, incomplete/inconsistent state evidence or unavailable historical data: blocked/unavailable. Preserve observations already established; do not invent an outcome.
2. Signer checkpoint ancestry conflict or regression: block state-changing recovery. Still permit read-only observation of a current receipt.
3. Same-hash current success or asset-failure inclusion: no retry; assess current authorization and dependent operations before any new action. Same-hash outer revert: record **“outer transaction reverted; wallet authorization may remain usable”**, then continue below. Do not call this authorization cancelled or resolved.
4. Authorization invalid at H due to advanced wallet nonce, incompatible configuration/epoch or expiry: provisional release eligibility only. Apply enrollment compatibility and normal signer rules to any next action. Expiry leaves the retained transfer intent in place; a fresh reviewed revocation, not a conflicting transfer, is the intended next action if its other preconditions hold.
5. Any cancellation evidence: prohibit transfer retry and restrict consideration to revocation. Incomplete intent evidence blocks recovery; it is not equivalent to no cancellation.
6. Current state below signer floor: block new signing and exact retry in this first implementation. See the explicitly deferred exception below.
7. Process outstanding attempts in ascending outer relay nonce. Lower unresolved predecessors, relay gaps or unknown pending occupancy block dependent recovery. Relay nonce advanced rules out exact retry of the old raw transaction, but does not cancel its inner wallet authorization. Consider revocation through the scoped lane only when its preconditions hold.
8. Otherwise offer exact retry only for an absent/orphaned original transaction with both nonces current, complete intent evidence, no cancellation and sufficient remaining validity. Use a named local policy margin of 30 seconds, checked against both H.timestamp and the current local review clock at plan creation and immediately before sending. This is a conservative local scheduling margin, not an inclusion guarantee. If insufficient, wait/expire the plan; never modify the signed window.

An outer-reverted transaction consumes its relay nonce but may leave the wallet nonce current. If so, ordinary new spending remains gated and revocation is recommended. If current state independently proves the authorization invalid, step 4 applies instead. This avoids assuming every reverted request was valid in the first place.

### Floor-recovery exception deferred (C4)

Accept Claude's availability diagnosis: a reorg below pruned signer history can leave the account unable to progress. Do not yet accept the proposed retry exception as sufficient. Replaying an orphaned transfer is a new inclusion on the current branch; it does not necessarily reconstruct the old execution outcome. Its asset behavior may differ, and recorded inclusion alone does not establish absence of subsequent cancellation.

There is also an ordering dependency: C1's ancestry gate can block the same explained-floor scenario before C4 could apply. Allowing a floor exception alone therefore does not solve that case. A future exception needs a separately reviewed branch policy, authenticated history of signer intent/floor advancement and cancellation, and explicit approval of present effects. No floor reset, implicit bypass or promise of complete reorg availability is introduced here. Classify the condition as an explicit account-level blocker, not a permanently spinning retry.

### Cancellation evidence and relay occupancy (C5, C6)

Add a read-only signer query under its lock for a specified epoch/nonce. Return revision, floor, retained checkpoint, whether relevant intent was retained or pruned, transfer digest if present and revocation-latch presence. Return no private keys or signature bytes. Any coordinator revoke record at that epoch/nonce, including merely prepared records, is sticky cancellation intent. There is no abandonment operation in this milestone; the UI must explain that preparing revocation disables transfer retry.

Do not adopt the proposed “retained signer intents OR contiguous operation index” completeness rule without qualification. The index authenticates count/session binding and checks gaps; it is not a complete audit of every signer action. The signer can persist intent before the coordinator persists the operation response. Require validated coordinator records AND a current response from each relevant signing slot. If a required signer has pruned the nonce, cancellation completeness is unresolved until a separately reviewed durable evidence mechanism exists. Missing, inconsistent or unavailable records block retry. This preserves the crash ordering gap identified in the current architecture rather than assuming it away.

Relay nonce allocation always starts from the proof-verified nonce at H. Pending state is a separate conflict check, never the source of truth for confirmed nonce consumption. Within the declared isolated single-node, single-coordinator lab, a new revocation at N may compete with a known orphan only when verified nonce=N, no other recorded attempt owns N, and a supported node adapter can enumerate pending/queued relay transactions and establishes none are present. A pending nonce count alone is insufficient. If the adapter cannot establish this, refuse. Disclose the race explicitly; either envelope can win.

This is not a public-network absence guarantee. Shared-mempool replacement remains unsupported and can block the account. A relay-only no-op is a possible future design subject to fee ceilings and review; even a successful no-op would not revoke the wallet signatures. Do not implement it as an automatic escape.

### Plans, storage and sequencing (C9, C10)

Bind each plan to the service-lock instance ID as well as its existing bindings. Lock order: coordinator in-process gate, journal action lock, journal write lock. Read-only signer queries/signing occur before journal locks; recheck captured signer revisions before authorizing the journal action, with exclusive coordinator control under the declared model. An unexpected concurrent signer change invalidates the plan. Never nest a signer lock under journal locks.

Persist plan consumption and the uncertain-send attempt in one atomic bounded recovery-record write before the network send. If durable commit fails, do not send. Journal state after a restart is reconstructed conservatively from that record plus the immutable original transaction; a consumed plan is never reused.

Use `Phil.PQ18.Session.v1` and a matching recovery reader. PQ-16/17 entry points must reject it. Observations live outside journal/ with at most one canonical metadata record and one bounded staging record per operation; abandoned staging records require reviewed cleanup before new attempts. Canonical observation budget: 10,000 × 64 KiB = 625 MiB; staging budget no greater than another 625 MiB, with explicit file counts. These are ceilings, not storage reservations. Original journals retain their separate 2 MiB/file and 10,000-file limits. Reject unknown files or exceeded quotas without overwriting readable evidence. Validate exact cap and interrupted-write behavior before integration.

Implement versioned persistence before connecting any state-changing recovery command, rather than after the scoped gate. Safe build order: observation interfaces/collector; pure decision model and overlap cases; signer intent query; versioned records and restart behavior; gate and commands; local lifecycle validation; unlock optimization last. Keep every component disconnected from production entry points until its prerequisites pass.

### Cache qualification and optional receipt proofs (C11, C12)

Accept canonical-anchor caching only for historical inclusion facts already verified at/below that anchor and covered by the declared chain-view trust assumption. An unchanged anchor does not refresh nonce, keys, balances, pending control changes, expiry, relay occupancy or signer intent after that anchor. It also does not explain a previously missing receipt. Those action inputs still need fresh observation. A cache records coverage and evidence provenance; missing coverage is not success. Ancestor/hash checks do not convert RPC trust into independently verified consensus.

Receipt-trie verification is deferred. If added, bind each receipt to its own inclusion block's receiptsRoot and that header's ancestry to H, not to H's receiptsRoot unless inclusion is in H itself. It establishes consistency with the trusted header, not independent finality.

### Additional acceptance scenarios

Add tests for taller incompatible branches without mining; lower H and unavailable ancestry; each overlapping row in the ordered rules; outer revert with current versus already-invalid authorization; signer-persisted revocation absent from coordinator history; prepared-only cancellation; missing/pruned intent query; same-nonce orphan competition with versus without pending-enumeration support; retry margin boundary and advancing clock; service-instance change; interruption of atomic plan consumption; schema rejection and metadata directory quotas; unchanged cache anchor with changed current nonce, expiry or cancellation intent. All remain planned and unexecuted.


## Review 05 clarification: signer coverage assumption

The offline scan queries slots 0 and 2. Each allowed pair (0,1), (0,2), (1,2) intersects that set, but this establishes coverage only if these are the sole signing stores for those keys and each persists intent before producing a signature. Cloned stores, backups used for signing, another session, or signing outside this protocol invalidate that completeness claim. A quorum-intersection argument cannot establish exclusive custody. The current implementation does not attest to that assumption. A recorded revocation is cancellation intent; it is not proof that on-chain authorization has been cancelled. F6's explicit pair-level evidence tests remain pending.
