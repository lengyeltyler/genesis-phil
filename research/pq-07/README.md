# PQ-07: proof-backed transfer review prototype

Local research only. This milestone adds a terminal review interface and verification of EIP-1186 account/storage proofs against a separately supplied trusted checkpoint. It does not deploy or change any Phil contract, implement a production light client, or handle user private keys.

## Reproduce

From `research/pq-07`:

```sh
npm ci --ignore-scripts
```

Then from `research/pq-01`, with its existing pinned dependencies:

```sh
node ../pq-07/run.cjs
```

The runner creates a new in-process Hardhat chain, deploys unchanged PQ-06 accounts and disposable fixtures, obtains a trusted lab checkpoint through its direct node connection, and builds a separate relay packet. It tests verification, refusal, CLI confirmation and real-signature transfers. All test secrets remain in memory and are overwritten where possible; this is not a secure-erasure guarantee.

The new proof dependency is pinned to `@ethereumjs/trie` 6.2.1 and its transitive packages are locked in PQ-07's package-lock. Installation used ignore-scripts; npm reported zero advisories for this added dependency tree at setup. That does not remove the existing PQ-01 toolchain advisories or establish absence of supply-chain defects. Node/ethers/solc/Hardhat remain the pinned PQ-01 versions.

## Inspect the interface

`results/review-screen-eth.txt` and `results/review-screen-erc20.txt` are saved examples. They contain full public addresses and exact raw amounts, not private keys. No token symbol, recipient alias or token decimal count supplied by the relay is trusted/displayed. ETH additionally gets a decimal ETH conversion without floating-point arithmetic.

The standalone reviewer is:

```sh
node ../pq-07/review-cli.cjs TRUSTED_ANCHOR.json RELAY_REQUEST.json
```

It validates inputs, displays the decoded transfer and requires `APPROVE <full digest>` to record approval. It creates no signature and submits no transaction. There is deliberately no noninteractive yes flag. The test harness supplies the confirmation automatically only for its disposable local experiment.

Saved proof packets expire under the 120-second lab freshness policy. Trying an old saved packet later should refuse; it is not a live signing session. Rerun the harness to generate and exercise fresh packets. Do not bypass freshness checks to make an old example approve.

## Files

- `review.cjs`: strict request parsing, state proof verification, field derivation, spending policy checks, immutable review object, confirmation/expiry guard.
- `review-cli.cjs`: no-key terminal interface; bounded JSON input files and explicit confirmation.
- `run.cjs`: fresh local fixture, malicious relay mutations, new-state refusal checks, CLI tests, and ETH/token transfers signed only after review.
- `TRUST-MODEL.md`: assumptions and production work still needed.
- `results/pq07.json`: refusal cases/reasons, reviewed real transfers, source hashes and trust boundaries.

## Important limits

Enrollment and checkpoint files are trusted inputs in this prototype. They are NOT made trustworthy simply by being separate files. In the test, the same harness controls the local node and creates those inputs; adversarial tests modify the relay packet while keeping that trust boundary fixed. A production signer needs a separately authenticated enrollment and chain-root/finality source. No consensus validation or independent network-root acquisition is implemented here.

The review receipt is ordinary local JSON, not cryptographic evidence of consent. A future signer must not accept a receipt uploaded by a coordinator as authorization. The tested signer uses the approved in-memory review object and recomputes/verifies the resulting signatures. This does not create a secure hardware display or protect against local malware.

Proofs describe one block, not the future. State may change after review; refresh before signing/submission when possible, simulate, and rely on contract nonce/epoch checks to reject stale execution. The local trusted minimum-block rule is a supplied policy, not a persistent signer checkpoint database.

Claude's earlier review did not cover PQ-07. Physical testing, independent cryptographic/contract review, trusted signer key storage and production operational procedures remain outstanding.
