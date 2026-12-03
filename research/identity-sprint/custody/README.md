# Sprint 2 · Ethereum custody rehearsal

This research account directly checks ML-DSA-44 signatures in EVM code. It supports outgoing Genesis NFT transfers, daily-key rotation, and replacement of a lost daily key by an independent offline key. Anyone may relay a signed action. The signer commits to its chain, account, collection, nonce, epoch, purpose, payload and deadline. A replacement requires the new key's signature too. Previously enrolled key blobs cannot be enrolled again.

The account address identifies the user. The relying party asks the contract for the current login digest and validates the signature against current chain state. Personal login survives sale of the token; a site can separately require current ownership. Restarting the verifier discards unused challenges. Revocation applies to new proofs; a production site must also revalidate or expire already-issued sessions.

## Reproduce

Use the toolchain in the parent README, including Python 3. In a clean checkout of this PR, from research/identity-sprint:

    git clone https://github.com/fireblocks-labs/evm-ml-dsa-verifier /tmp/phil-mldsa-sprint2
    git -C /tmp/phil-mldsa-sprint2 checkout --detach cca262b537a5ac2ee55efb427e5c61de0308e566
    export PHIL_VERIFIER_SRC=/tmp/phil-mldsa-sprint2
    npm ci --ignore-scripts
    PHIL_CUSTODY=1 npm test

For the original Genesis contracts on the pinned fork:

    export PHIL_FORK_BLOCK=26100000
    export PHIL_ARCHIVE_RPC="$(node select-archive.cjs)"
    PHIL_CUSTODY=1 npm test

The run measures receipt gas for the shared helper and verifier, prepared public keys, the individual account, transfers, rotation and recovery. Both rotation and recovery need a separately deployed new key. All transactions run in Hardhat; CI checks the canonical fork block hash and the released NFT, factory and EntryPoint code hashes.

## Custody assumptions

* The original Sprint 2 account had a dedicated, immutable recovery public key. Sprint 3 adds atomic replacement of both keys in this research branch. Whoever controls it can immediately replace the daily key. Losing both secrets, losing the recovery secret and then the daily device, or disclosure of the recovery secret are unresolved production cases. This sprint tests device loss using a separate in-memory test key; it does not qualify backup hardware or a real restoration UX.
* The pinned Fireblocks Labs verifier is unaudited research code. It expects prepared public-key blobs. The test generates each key locally with OpenSSL, runs pinned preprocessing and compares the deployed runtime byte-for-byte with its output before signing. The account enforces the signed choice of blob; it does not independently establish correct key generation or preprocessing on-chain. A production signing client must validate the full proposed key material before approving enrollment. See the upstream deployment requirements in docs/SAFETY.md.
* Direct relayed calls model authorization; fee sponsorship, ERC-4337 integration for V2, finalized-state policy, desktop/web keystores and a general asset wallet are outside the prototype. Use simulated assets only.
