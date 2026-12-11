# Phil PQ-07: proof-backed signer review

Completed 2026-12-07. The new local reviewer derives account information from Ethereum account/storage proofs, displays the exact transfer, and requires confirmation of the full digest. Two real SLH-authorized transfers completed through this reviewed path. No Phil contract or production source was changed.

## What was added

- Root-anchored proof verification for the account, its mutable state, verifier and pinned lab token, using EthereumJS Trie 6.2.1.
- A separately supplied trusted enrollment/checkpoint record. Account codehash and compiler-derived storage layout are pinned; verifier/token codehashes and profile are checked.
- A terminal review screen showing full account/recipient/asset/fee-beneficiary addresses, exact amounts, gas budgets, epoch/nonces, validity interval, current keys, profile/codehashes, balances and checkpoint identity.
- Strict parsing, fixed-size identifiers, canonical unsigned integers, bounded input/proof sizes, rejection of extra misleading request fields, and no relay-supplied labels or decimal metadata.
- Explicit full-digest confirmation, an immutable in-memory reviewed object, and expiry/reuse checks. The CLI itself holds no keys and emits only an unsigned local review receipt.

## Validation

**49 refusal cases passed**, covering altered account-state claims, replaced keys, modified checkpoint fields, corrupted/missing/duplicate proofs, substituted proof addresses, mismatched build enrollment, malformed values, stale/future checkpoints, rollback below a trusted minimum, invalid windows, insufficient funds, expired/wrong/repeated confirmation, stale spending nonce, valid proof of a pending freeze, and valid proof of changed verifier code.

Changing a proposed recipient to another valid address produces a different displayed recipient and digest. It is not automatically recognized as malicious intent: the human must review the proposed action. The program refuses inconsistency, not arbitrary user intent.

The actual CLI accepted the exact confirmation and rejected a refusal response. Display assertions checked key public fields. Tests used automatic confirmation for disposable fixtures; no human usability study was performed.

The test-signing step used the actual approved digest/context, verified that its two test keys belonged to the proved current set, signed with fresh SLH-DSA keys, and locally checked each signature. The unchanged PQ-06 contract then accepted the same request. Successful events, exact recipient balance changes, exact fee payment and stale/replay refusal were checked.

| Reviewed real-signature local transaction | Receipt gas |
|---|---:|
| ETH transfer | 3,538,327 |
| Lab ERC-20 transfer | 3,519,908 |

These are individual random-signature samples, not averages or gas upper bounds. The saved public screen and proof packet contain no secret keys or backups. A later run changes test keys, addresses/digests and sample gas.

## Exact trust boundary

Proofs authenticate values **relative to a trusted state root**. The lab assumes the entire checkpoint tuple—chain, block number/hash, state root and timestamp—is authentic and uses a separately pinned enrollment/build record. Merely putting those records in another file is not a secure enrollment procedure.

The harness creates its trusted inputs through a direct connection to its own local node. Malicious-relay tests change the request/proofs while keeping this boundary fixed. No production light client, block-header reconstruction, consensus verification, finality/reorg policy, independent root distribution or persistent rollback-resistant checkpoint store is implemented.

The provisional policy rejects checkpoints older than 120 seconds, future checkpoints and heights below the supplied trusted minimum. It is a lab policy, not a mainnet finalized-root policy. Saved examples intentionally expire. Proofs describe a block; they cannot guarantee that state will remain unchanged after review. Refreshed verification/simulation and the contract's nonce/epoch checks remain necessary.

An unsigned review receipt is not proof of user consent. A future signing service must not trust a coordinator-uploaded receipt as authorization. The demonstrated path uses the approved in-memory object directly. Neither that object nor a terminal prompt protects against a compromised host or proves physical key isolation.

## Next software work

The next integration task is persistent signer state: encrypted test-key storage/restoration, authenticated enrollment and checkpoint updates, restart/rollback handling, and a careful review-to-sign flow that never treats relay-provided receipts as authority. Spending-request revocation and relay resimulation also remain open. A production GUI, token review, gas-bound proof and independent audits remain required before real custody; physical testing can stay deferred while these software tasks proceed.

## Reproduction and dependencies

See `research/pq-07/README.md` and `TRUST-MODEL.md`. Install the isolated PQ-07 dependency with its lockfile, then run the harness from PQ-01. It reuses PQ-01's compiler/runtime and unchanged PQ-06 contract sources. All contracts/balances were local; no public RPC, user secrets, deployment, commit, push or merge was used.

The added dependency tree reported 0 npm advisories at the recorded check. That is not a security guarantee and does not clear existing PQ-01 development-tool advisories. Claude has not reviewed PQ-07.

Protocol references: [EIP-1186 account/storage proofs](https://eips.ethereum.org/EIPS/eip-1186) and [Ethereum's Merkle Patricia trie documentation](https://ethereum.org/en/developers/docs/data-structures-and-encoding/patricia-merkle-trie/). Proof verification here uses a pinned library; it is not a newly designed signature scheme.
