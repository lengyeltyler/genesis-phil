# Phil local activity

Double-click [Start-Phil-Activity.command](../../Start-Phil-Activity.command) in the Mac checkout. Alternatively run `node research/activity/view.cjs` from the repository root and open the printed loopback URL. Use Node 22.14.0 with the existing locked PQ-01 and PQ-07 dependencies. For a clean checkout, follow the two npm ci steps in [the lab setup](../pq-18/RELAY-LEDGER.md#reproduce). The launcher installs nothing.

Allow about a minute. A new [PQ-10 lab](../pq-10/README.md) creates test keys, deploys disposable contracts and funds them inside Hardhat on chain 31337. The deterministic deployment address may repeat on different runs. Never send funds there. The underlying lab signs its own test checkpoints. Neither the worker nor the page calls the operation signing or submission functions.

Select ETH, token or revocation to inspect one of three competing drafts. All use the same spending nonce. A nonce identifies the spending position that an operation would consume. A checked proof means the lab reviewed a draft and matched its digest to the local contract. It grants no approval. The page shows the account balance read during setup. For recorded examples of later stages see the [offline replay](../replay/README.md).

The viewer starts a separate fixed-purpose process. It receives selected public snapshot fields over IPC. Only GET requests for the page and snapshot at a random local path are supported. Keep the URL private. This assumes a trusted local machine and trusted dependencies. The viewer sees no signer store, approval command, wallet connection or RPC endpoint. PQ-18 stays disconnected.

The lab closes and removes temporary signer stores after review. A hard interruption could leave temporary files. The page labels the final snapshot and stops polling. Ctrl+C closes the listener, otherwise it stops after 15 minutes. An open page may retain the snapshot until closed. Relaunch for fresh data.

## Focused validation

On macOS the worker produced an initial account view, then prepared and reviewed each of three requests with zero approvals. The viewer served the page and snapshot and refused the bare root, POST, wrong Host, foreign Origin, cross-site fetch, sign path and extra query. Browser inspection covered all three detail views. These checks cover the new connection only. The 828 previously recorded PQ-18 checks were not repeated.
