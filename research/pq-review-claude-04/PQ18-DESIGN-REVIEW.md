# Claude review 04: PQ-18 reorg-handling design (pre-implementation)

Reviewer: Claude (Opus 5.5), December 10, 2026. **Design review only**: nothing was implemented, run against a chain, signed or broadcast. It is not an audit. The PQ-18 acceptance scenarios remain **untested**. Labels: **[S]** statically checked against source · **[D]** design reasoning · **[C]** Codex evidence I did not reproduce.

**Read:**
- `research/pq-18/REORG-DESIGN.md` (cited as `D:<line>`);
- `pq-17/journal.cjs`, `workflow.cjs` and `signer.cjs`;
- `pq-16/records.cjs`;
- `pq-06/TransferStudy.sol` and `pq-09/TransferRevokeStudy.sol` (nonce semantics);
- my review 02 (F02-06) and review 03 (P16-02);
- `outputs/Phil-PQ17-Mac-Validation.md`.

**Code facts this review relies on [S]:**
- `workflow.cjs` L49: `fresh()` runs `evm_mine` before every capture.
- `signer.cjs` L23–25: the signer's checkpoint check is block-number and timestamp monotonicity only, with no ancestry check.
- `workflow.cjs` L117: the blanket gate (`submission_unknown`, `submitted` or `reorged` blocks every submission).
- `workflow.cjs` L124 reads the relay nonce with `'pending'`; `journal.cjs` L63 uses `'latest'`.
- `journal.cjs` L56/L71: always rewrites the journal.
- `records.cjs` L3: `terminal` includes `reverted_local`.
- `TransferStudy.sol` L23/L42 and `TransferRevokeStudy.sol` L16/L27: the spend nonce increments inside the outer transaction, so an outer revert undoes it.

## 1. Accepted decisions

All are [D] unless noted.

1. **Four separate dimensions:** historical inclusion, current observation, authorization validity at H, and permitted action. Relay-nonce consumption, a missing receipt and an elapsed window are never cancellation (your point 1).
2. **Local inclusion is provisional.** There is no local finality authority, and "terminal" in `records.cjs` is a storage rule, not a gating rule (points 2 and 7).
3. **Distinct nonce consequences** [S against the contracts]:
   - success and inner asset failure consume the wallet spend nonce;
   - an outer revert (fee failure, window, signature) consumes only the relay nonce;
   - always re-read current state.
4. **Exact retry is the identical persisted raw bytes.** No re-signing, re-windowing or fee change; it is refused when retained cancellation evidence exists or evidence is incomplete (point 3).
5. **Never lower signer floors, restore older signer files or recreate keys** to regain availability (point 4).
6. **Coherent observations at a named block H** with proof-verified account and relay state, a bounded three-attempt collection, and receipts labelled as provider observations (point 6).
7. **One-use plans** bound to session, operation, journal hash, transaction hash, H, signer revisions and action. The attempt is persisted as uncertain before sending. Restart never resends and invalidates plans (point 6).
8. **Bounded per-operation observation storage** with immutable submission facts kept separate from mutable observations. Reaching a cap refuses the update and preserves readable evidence.
9. **Unlock optimization deferred** until the gate exists. Never skip "terminal" rows. Show cached status as "not refreshed" (point 7).
10. **Implementation order** (model → gate → recovery commands → restart → optimization) and the explicit admission that not every reorg is recoverable.

## 2. Corrections (concrete, in priority order)

### C1 (High): `checkpoint_conflict` is self-masking in the current code

The signer rejects only a lower height, or the same height with a different anchor. Any taller branch passes. Because `fresh()` mines a block on every capture, the coordinator itself pushes the new branch past the old checkpoint on the first observation. The design's rule "do not mine blocks merely to mask the conflict" (D:53) is therefore broken by the existing observation path.

*Example:* the signer retains a checkpoint at height 120 on branch A. The chain reorgs to branch B at height 118. Two captures (each one mining a block) reach height 120 on B, which `'conflicting checkpoint'` catches. The third reaches 121, which the signer accepts silently: a branch change with no conflict ever recorded.

*Fix:*
- Recovery observations must not mine.
- Add an explicit ancestry check: if the retained signer checkpoint height ≤ H.number, the canonical hash at that height must equal the retained hash. Otherwise `checkpoint_conflict` persists **regardless of later height** until an explicit, reviewed re-anchoring rule exists.
- This check belongs in the coordinator gate *and* should be specified for the next signer version. It is not a floor reset.

### C2 (High): The resolution table needs a defined evaluation order

The rows overlap. For example, "orphaned + wallet current + relay advanced + latch" matches rows D:54, D:55 and D:57. Replace "apply restrictions first" with an ordered decision list in which the first match decides:

1. **Binding or evidence** failure (D:52) → `blocked` / `observation_unavailable`.
2. **Branch/ancestry check** (C1) → `checkpoint_conflict`.
3. **Valid current inclusion of the same hash** → record the outcome, no action (D:51). For `included_reverted_local`, go on to step 4, because the authorization is still current (C3).
4. **Authorization cannot execute at H:** wallet nonce advanced, epoch/configuration changed, or window expired at H → *release eligible at H* (provisional; re-close on a branch change).
5. **Cancellation evidence** (any retained latch or revoke intent, C6), or incomplete evidence → no transfer retry; go on to the relay check for revocation only.
6. **Signer floor below required, unexplained** → `signer_floor_conflict` (see C4 for the explained case).
7. **Relay state:**
   - lower than the outer nonce → `relay_gap` (wait);
   - identity unclear → `relay_conflict`;
   - advanced → no exact retry, revocation only;
   - equal → go on to step 8.
8. **Exact-retry preconditions** (C7 window margin) → `review_exact_retry`; otherwise `wait`.

Keep "can this authorization execute at H?" (steps 3–4) separate from "what may we do?" (steps 5–8). Only the latter consults signer state.

### C3 (Medium): Outer revert needs its own row

`included_reverted_local` (for example a fee-recipient failure) leaves the wallet envelope **current and publicly visible**, since its signatures sat in the reverted calldata, while consuming relay nonce N. It must route to the "relay advanced, wallet current" treatment: no exact retry, gate stays closed, revocation recommended.

Today `records.cjs` compacts `reverted_local` as terminal. That is fine for storage, because the journal keeps the raw bytes, but the UI must not show it as "failed" or "done". Add the revert outcome to the D:111 scenario in exactly these terms.

### C4 (Medium): An explained floor conflict must not make the account permanently stuck

D:53 blocks both new signing *and exact retry* whenever the chain is below a signer floor. Consider an orphaned transfer at nonce n that had been included, after which a later signing advanced the signer floor to n+1, and the branch then dropped nonce n:
- no revocation at n can be signed (below the floor);
- retry is blocked;
- the account gate stays closed;
- nothing else can ever advance the nonce.

The only exit is a third party rebroadcasting the transfer. That recreates the reorg deadlock.

*Fix (no floor reset):* allow **exact retry only** (no signing) when every one of these holds:
- (a) the operation's own last recorded inclusion consumed exactly that `{epoch, n}` (success or asset failure);
- (b) the coordinator records contain no other operation at `{epoch, n}`, transfer or revoke;
- (c) the signer floor equals `{epoch, n+1}`, or is otherwise consistent with a contiguous sequence of this coordinator's own included operations, retried in ascending relay-nonce order;
- (d) no cancellation evidence (C6).

Otherwise the floor conflict is a genuine, documented blocker. Retrying restores the history the floor already reflects; it grants nothing new.

### C5 (Medium): Define "relay nonce free" and name the orphan-at-same-nonce case

D:59 says pending counts are not proof, while D:80 requires the next nonce to be "demonstrably free". In the main revocation case, the orphaned outer transaction still holds relay nonce N:
- the relay is current at N;
- the user wants to cancel;
- a revocation would need nonce N.

Whether that counts as a "replacement" is undefined.

*Fix:* define the conditions within the single-coordinator local model. Relay nonce N is usable for a revocation when:
- the proof-verified relay nonce at H equals N;
- no coordinator attempt record uses N other than the known orphan;
- the local node reports no pending transaction from the relay.

Then the revocation at N **competes** with the orphan; either may land, as D:72 already accepts. Where a public mempool may still hold the orphan, this *is* a replacement and stays blocked. State that this blocks the account, not just the operation (gate closed, both recovery actions refused). The minimal later exit is a user-confirmed relay-only no-op at N within a fee ceiling. That depends on F02-09, and it cancels only the outer transaction, never the wallet authorization.

### C6 (Medium): Specify what cancellation evidence is complete

`S.inspect` exposes only counts and the floor. The coordinator cannot read latches today.

*Fix:*
- Add a read-only signer intent-status query for one `{epoch, nonce}` under the signer lock. It must never sign.
- Treat **any** revoke operation in the coordinator records at the same `{epoch, nonce}`, in any state (prepared, partially signed, signed, submitted), as cancellation intent unless the user explicitly abandons it through a defined, recorded action. That action does not exist yet, so it is a decision for you.
- Use coordinator records as a second, unpruned evidence source. Evidence counts as *complete* when signer intents for that nonce are retained, **or** when the operation records are contiguous (authenticated index) and show no revoke operation at that nonce, under the declared single-coordinator model.
- Otherwise the result is `intent_evidence_incomplete`.

### C7 (Low): Retry window margin and an explicit expiry path

- Offer exact retry only if `validUntil ≥ H.timestamp + margin`. Otherwise a retry predictably outer-reverts on "window", consuming the relay nonce and changing the case.
- Make D:60 explicit about the path out. "Expired at H" is a step-4 release condition (provisional, because a fork from before expiry can revive it). The path out is then an ordinary reviewed revocation at the same nonce, since the signer will still refuse a different transfer there.

### C8 (Low): Ordering and consistent relay reads

- Recovery processes operations in ascending outer nonce; no operation is acted on while a lower-nonce operation is unresolved.
- Use the **proof-verified** relay nonce at H everywhere. Today submit uses `'pending'` (L124) and retry uses `'latest'` (`journal.cjs` L63).

### C9 (Low): Plan and lock specifics

- Bind plans to the PQ-17 `service.lock` instance id, so a restart invalidates them by construction.
- Mark the plan consumed **durably, in the same write** as the uncertain-attempt record, before sending.
- Fix the lock order: in-process operation gate → journal `action-lock` → journal `lock`.
- Signing a revocation is a separate, earlier operation. Never take a signer lock while holding journal locks.

### C10 (Low): Versioning and recovery-tool bounds

- New observation or plan files need a **new session schema marker**, so that PQ-16 and PQ-17 entry points refuse PQ-18 sessions (they already check `Phil.PQ16.Session.v1`), together with a PQ-18 recovery reader.
- Place observations outside `journal/`, or update PQ-17's journal-directory bound (`4×MAX_OPERATIONS+64`) and test it at the cap. Otherwise P16-01 repeats.
- The worst-case total is about 10,000 × 64 KiB of metadata. Declare a directory budget.

### C11 (Low): Unlock optimization through a canonical anchor

Cache conclusions together with an anchor `(height h, hash)`. Before any dependent action, one check that the hash at h is still canonical proves that every record included at or below h is unaffected. Only records above h need fresh checks. On a mismatch, walk back (bounded) to the fork point and invalidate everything above it. This satisfies P16-02 and D:94–95 without skipping records, while still trusting the RPC.

### C12 (Optional): Receipt evidence

Receipts can be checked against the `receiptsRoot` of the header bound to H, by rebuilding the block's receipt trie locally. This turns "provider observation" into "consistent with the H header", which is still under checkpoint trust.

## 3. Unresolved blockers

- **B1:** Orphan at the same relay nonce on a network with a shared mempool (C5). Needs fee-ceiling policy (F02-09) and a reviewed relay no-op.
- **B2:** Unexplained signer-floor or ancestry conflicts (C1, C4). Re-anchoring after a genuine deep reorg has no safe rule yet.
- **B3:** Cancellation-intent abandonment (C6) is undefined.
- **B4:** Production finality and receipt authentication are out of scope (D:9).
- Not changed by this design: same-host authority (F02-03), paired rollback (F02-08), gas assurance (F02-07), KDF/backup policy (F02-10).

## 4. Prioritized implementation steps

1. **Observation collector:** H-bound and mining-free, with proof-verified account and relay state, ancestry check against signer anchors (C1), and the three-attempt bound. Use deterministic model fixtures.
2. **Pure decision function:** implement the ordered list in C2, including C3, C4, C6 and C7. Unit-test every table row and every row overlap as a model, with no chain.
3. **Read-only signer intent-status query and record-scan evidence (C6).**
4. **Scoped gate and recovery lane,** with relay ordering and the nonce definition (C5, C8), plans and locks (C9). Remove the L117 blanket gate only in this step.
5. **Versioned persistence (C10)**, with crash-resumable migration and capacity tests.
6. **Local-chain lifecycle tests** of the acceptance table (D:103–118), plus the overlap cases above.
7. **Only then:** anchor-based unlock optimization (C11) and no-op journal-write avoidance.

## 5. Correction to my earlier handoff

Codex is right: `derive.cjs` lists **9** derived files, not 12. The 12 I reported was wrong in `pq-17/README.md` and `pq-review-claude-03/HANDOFF.md`. I have not edited those files in this review-only pass. Codex's Mac validation (17 lock checks, 11 recovery, 29 integration on PQ-16/PQ-17, 9 floor, the 500-signature soak) is Codex evidence [C].
