# Local node capability contract — preflight

Selected client: the repository's PQ-01 Hardhat 2.30.0 in-process EDR network, Osaka, chain 31337. Use a fresh local instance with no HTTP endpoint, external provider, wallet or deployment. This is a controlled EVM and pool experiment. The driver alone owns setup, dummy state, mining, local test traffic and snapshot reversal. The observer receives a restricted function. No wallet credentials, signed wallet requests or live actions.

## Predeclared measurements

Before scenario tests, probe each method and record observed availability in a separate sanitized report. Reject a different chain. Record client version, genesis and head. These are the only candidate reads.

| Method | Observable | Cannot infer |
|---|---|---|
| eth_chainId, eth_getBlockByNumber | Local chain ID, numbered header and latest head. Recheck H after reads. | Honest headers or consensus finality |
| eth_getProof | Account and storage paths at a named height, checked against H by the existing collector | Genuine wallet enrollment or independent canonical chain |
| eth_getTransactionReceipt, eth_getTransactionByHash | Provider-observed receipt, inclusion block and transaction fields for a known hash | Cancellation from absence or unknown competitors |
| eth_getTransactionCount (latest, pending and numbered) | Node-reported nonce at each tag. Pending may count contiguous entries. | Contents of gaps, completeness or free nonces |
| eth_pendingTransactions, txpool_content, txpool_status, txpool_inspect | Probe local pending list and pool extensions. Distinguish unsupported from empty. | Coverage of other nodes, future transactions or unreported queues |

Record unsupported or malformed responses as unavailable. Never upgrade unknown to clear. Measure stable, behind, alternate branch, missing history, unavailable and conflicting views. Identify any injected failures separately. For target nonce 2 and predecessors 0 and 1, record presence, observed replacement, competing candidates, absence and ambiguity. Require a named block reason for every slot. Every outcome stays disconnected and non-executable. A local gas observation gives no testnet fee bound. No public-network behavior follows from this experiment.
