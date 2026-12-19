# Phil local activity

Double-click [Start-Phil-Activity.command](../../Start-Phil-Activity.command) in the Mac checkout. Alternatively run `node research/activity/view.cjs` from the repository root and open the printed loopback URL. Use Node 22.14.0 with the existing locked PQ-01 and PQ-07 dependencies. For a clean checkout, follow the two npm ci steps in [the lab setup](../pq-18/RELAY-LEDGER.md#reproduce). The launcher installs nothing.

Allow about a minute. A new [PQ-10 lab](../pq-10/README.md) creates test keys, deploys disposable contracts and funds them inside Hardhat on chain 31337. The deterministic deployment address may repeat on different runs. Never send funds there. The underlying lab signs its own test checkpoints. Neither the worker nor the page calls the operation signing or submission functions.

Follow the three setup screens or skip to the overview. The local worker starts independently of browser clicks. Computer, phone and offline device are illustrative labels for the three slots. No device is connected. Selecting a missing role shows which two remain under the contract policy. It never tests signing, destroys a key or recovers a device. Replay setup uses the current snapshot. Relaunch to create fresh keys.

Select ETH, token or revocation to inspect one of three competing drafts. All use the same spending nonce. A nonce identifies the spending position that an operation would consume. A checked proof means the lab reviewed a draft and matched its digest to the local contract. It grants no approval. The page shows the account balance read during setup. For recorded examples of later stages see the [offline replay](../replay/README.md).

The viewer starts a separate fixed-purpose process. It receives selected public snapshot fields over IPC. Only GET requests for the page and snapshot at a random local path are supported. Keep the URL private. This assumes a trusted local machine and trusted dependencies. The viewer sees no signer store, approval command, wallet connection or RPC endpoint. PQ-18 stays disconnected.

The lab closes and removes temporary signer stores after review. A hard interruption could leave temporary files. The page labels the final snapshot and stops polling. Ctrl+C closes the listener, otherwise it stops after 15 minutes. An open page may retain the snapshot until closed. Relaunch for fresh data.

## Explore the wallet

- **Requests** compares the successful outcome of each alternative using exact integer arithmetic. The worker reads the ETH balance, raw token balance, spending nonce and three enrolled public keys at one setup block. Review happens at later local checkpoints. Amounts assume the fixed lab recipients and fee beneficiaries. Network gas is separate from the wallet relay fee. No transfer is simulated or executed by this preview.
- **Signers** identifies three distinct contract keys by their Keccak-256 fingerprints. The activity worker opts into three configured signers. Uncheck one to see two remain, then another to see approval stop. Reset to restore the example. This is local page state only. Configuration describes the run and cannot establish current access, separate devices or a recoverable backup.
- **Recovery** explains missing signers, ambiguous submissions, missing receipts and the scope of revocation. This is guidance only. No request goes back to the worker.

## Focused validation

On macOS the worker produced an initial account view, then prepared and reviewed each of three requests with zero approvals. The viewer served the page and snapshot and refused the bare root, POST, wrong Host, foreign Origin, cross-site fetch, sign path and extra query. Browser inspection covered all three detail views. These checks cover the new connection only. The 828 previously recorded PQ-18 checks were not repeated.

The overview run read 10 test ETH and 1,000,000 raw lab-token units. The browser showed the 1,010 wei ETH cost, the 999,000 remaining token units after a hypothetical transfer and zero asset movement for revocation. The original two-store exercise went from two available signers to one, then zero, then two after reset. The missing-receipt guidance opened. No approvals were collected.

## Disposable onboarding mode

The [activity viewer](../activity/README.md) uses `openLab({readOnlySetup:true})`. This mode creates encrypted test stores for all three contract slots using the existing enrollment challenge, then reopens each to check the matching public key and empty intents. It returns only info, list, prepare, review and close. It rejects combination with testing mode. The default CLI continues to configure slots 0 and 2. The earlier PQ-10 transcript predates this option.

All stores share a host and are removed on normal close. The browser exercises a loss scenario using public labels. It does not collect signatures, rotate a key or establish that a surviving pair can be used on independent devices.
