# Sign in with Phil · Sprint 1

[Sprint 3 Mac, iPhone and iPad walkthrough](mobile/README.md) adds encrypted backups and atomic daily and recovery key replacement.

[Sprint 2 custody rehearsal](custody/README.md) adds contract-enforced transfers, rotation and recovery on a separate prototype account.

This disposable demonstration transfers a simulated Genesis NFT through a signed V1 UserOperation, enrolls an ML-DSA-44 public key by its SHA-256 SPKI commitment in a receiver, and exercises holder sign-in and two-key rotation through an independent relying-party handler. The receiver checks the NFT collection. Each sign-in reads ownership. The website stores the latest authorized key in memory. Rotation takes signatures from both the current and proposed keys on the same challenge. Signing keys stay in the local demo process and short-lived restricted temporary files.

## Run

From this directory use Node 22.14 or a compatible Hardhat 2 runtime and OpenSSL 3.5+ with ML-DSA-44 on PATH.

    npm ci --ignore-scripts
    npm test

The default run deploys the exact V1 creation bytecode in the Build 97 public configuration. The NFT and EntryPoint are local fixtures. The test signs both mint and transfer operations with a fresh ECDSA key, checks ownership and metadata, prints wallet and deposit balances, and exercises sign-in, replay, wrong-site challenges, expiry, rotation and loss of ownership. The fixture EntryPoint does not charge fees and the fixture NFT has constant metadata.

To run the fork, use a post-launch archive block with an available public mint allocation and an archive RPC supporting historical Ethereum state. Block 26100000 is the sprint's candidate pin. All writes go to the in-process Hardhat network. It uses its own funded test signer. Keep the RPC URL read-only.

    PHIL_FORK_BLOCK=26100000 PHIL_ARCHIVE_RPC=https://ethereum-rpc.publicnode.com npm test

Fork mode checks the released NFT, factory and EntryPoint runtime hashes, deploys V1 through the real factory, mints a copy of an available original Genesis token inside the fork, transfers it, and compares both tokenURI and rendered art. It logs the block hash and before/after ETH and EntryPoint balances. The public RPC may require replacement if the archive is rate-limited or unavailable. The test neither reads a holder's secret nor requires an existing holder's authorization.

For the interactive website:

    PHIL_SERVE=1 npm test

Open http://127.0.0.1:8787. Click “Get a sign-in challenge”, paste the displayed base64 challenge into the demo terminal, then paste the terminal's base64 signature into the site and click “Verify”. The active demo key is the replacement key after rotation. The server binds only to loopback. Ctrl-C ends the demo. The test uses the same HTTP request handler in memory by default.

## Scope of the result

The stable login identifier is the prototype receiver address. The NFT ownership check is a separate holder entitlement. This particular demo requires both for access. The receiver is a one-way fixture with no outgoing asset path. Use only simulated tokens. The account binds the initial key, while subsequent rotation is local to one site's memory. A fresh verifier needs durable authenticated rotation history to learn the latest key; restarting this demo resets all state. The sprint does not implement post-quantum spend authorization, production recovery or cross-site revocation.

The next custody milestone is an enforceable, durable key epoch shared by relying parties and the account, with independent recovery, and measured Ethereum verification costs. Before considering real assets, exercise outgoing transfers, retired-key rejection after verifier restart, device loss and restoration, and the continuity of a personal login after selling the collectible.
