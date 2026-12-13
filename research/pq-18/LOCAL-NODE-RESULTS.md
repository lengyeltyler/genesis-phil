# Local observations and pending evidence

Run `node research/pq-18/local-node-tests.cjs` in a disposable checkout from the repository root with the existing PQ-01 and PQ-07 dependencies. No network listener, endpoint, keys or wallet files are required. The driver uses Hardhat's in-process EDR provider and its built-in test accounts. It refuses a different network, fork configuration or non-genesis start. It writes the [preflight report](results/local-node-capabilities.json) before setup, then [sanitized traces](results/local-node-tests.json) after the assertions. Genesis, head hashes and timestamps can vary. Compare outcomes across runs.

The [capability contract](LOCAL-NODE-CAPABILITIES.md) preceded scenario testing. Hardhat 2.30.0 provided blocks, account/storage proofs, transaction and receipt lookup, pending transactions and all three nonce-count views. Unknown hash lookups returned null. The client rejected txpool_content, txpool_status and txpool_inspect as unsupported.

## What actually ran

The driver installs dummy code and slot values in the disposable chain. The account always reverts. Local zero-value test transactions exercise mining, receipt lookup and replacement. The driver also owns snapshot reversal, automining control and injected faults. The unchanged collector sees only the restricted reads. It verifies real trie proofs and code hashes for that fixture. Enrollment, checkpoints and the incomplete intent summaries are synthetic. No Phil authorization, successful Phil transfer, authenticated signer ancestry, public provider or public reorg was tested.

All twelve decision traces blocked. A numbered head with compatible checkpoints verified. A mined revert consumed the relay nonce and left the simulated wallet nonce unchanged. Withholding the canonical receipt produced receipt_data_uncertain. Snapshot reversal put the head behind the prior inclusion. Mining a different block at the same height produced orphaned_local, and the previous branch's checkpoints produced checkpoint_conflict. Missing checkpoint history and unavailable proofs are injected omissions, not actual client pruning. A shifted clock and a wrong code binding also exhausted three attempts. Wrong chain input failed before RPC. After mining the replacements, the relay count was three and wallet nonce remained zero.

## Target nonce 2 and all predecessors

Every cell blocks. The fixed three-slot diagnostic never creates a plan. Each observation is tied to its collector scope, genesis and head. The diagnostic compares numbered and latest counts to the proof-derived relay nonce, reads pending count and list twice and rechecks H. A sample accepts at most 256 entries and each pending RPC has a two-second deadline. The injected provider is trusted to bound transport and decoding. A timeout cannot cancel arbitrary provider work. Reference hashes are laboratory comparisons generated on a reverted branch. They confer no authority.

| Scenario | Nonce 0 | Nonce 1 | Nonce 2 |
|---|---|---|---|
| Empty local list | missing_local | missing_local | missing_local |
| Queued target, pending count 0 | missing_local | missing_local | occupied_local |
| Partial prefix, pending count 1 | occupied_local | missing_local | occupied_local |
| Full prefix, pending count 3 | occupied_local | occupied_local | occupied_local |
| Higher-priced replacements between reads | competing_views | competing_views | competing_views |
| Replacement list stable | different_candidate | different_candidate | different_candidate |
| Two lists combined artificially | ambiguous_candidates | ambiguous_candidates | ambiguous_candidates |
| Entries omitted despite count 3 | count_without_entry | count_without_entry | count_without_entry |
| Entries removed from second response | pool_changed | pool_changed | pool_changed |
| Invalid, unavailable or stale evidence | pool_evidence_unavailable | pool_evidence_unavailable | pool_evidence_unavailable |
| After mining | nonce_consumed | nonce_consumed | nonce_consumed |

The duplicate, oversized, combined and omitted lists are injected. Head movement and replacement are real local node changes induced by the driver. Fifteen matrix samples cover 45 blocked cells. Three consecutive fresh processes reproduced the same normalized decisions, counts and slot reasons. The 29 tests count once.

## Remaining decision

A pending count equal to the mined count coexisted with a queued transaction. Even a stable list cannot rule out unreported relay candidates, another node's mempool or a change after sampling. The report always returns pendingRelay unknown and executable false. The original collector and assembler remain unchanged. No finality, honest-provider, global absence, public fee bound or testnet compatibility claim follows.

Next specify and test how a trusted local relay accounts for its own submission history, replacements, lower nonces and concurrent operations across restart. Distinguish local knowledge from network-wide absence. Retain an explicit block whenever the required fact is unavailable. No fabricated positive plan.
