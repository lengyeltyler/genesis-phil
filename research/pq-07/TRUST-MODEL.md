# PQ-07 trust model and review behavior

## What is authenticated

The reviewer checks account and storage Merkle Patricia proofs against an expected state root using EthereumJS Trie's root-anchored instance `verifyProof(root, key, nodes)` with secure-key hashing enabled. It does not use the static helper that can derive a root solely from supplied proof nodes. Account paths hash the address; storage paths hash the 32-byte slot.

From account proofs it derives account balance, storage root and runtime codehash, comparing the RPC's reported fields to the proved values. From storage proofs it derives the ordered keys, epoch, control nonce, spending nonce, pending proposal/configuration/time, and reentrancy-lock state. It proves the lab token's account balance mapping entry as well. Missing/duplicate slots and changed claimed values are rejected.

The trusted enrollment pins exact account runtime codehash, verifier address/hash/profile, token address/hash, and compiler-derived storage layout. Immutables are covered by the pinned deployed account codehash and reviewed enrollment; they are not incorrectly treated as storage slots. Verifier and token accounts are also proved against the same root. A proof of changed code fails enrollment comparison even when that proof is cryptographically valid.

Claims carried in the relay packet are only consistency assertions. Every displayed account-state value is derived from proofs or trusted enrollment and checked against them. Request recipient/amount/fees are proposed user actions, not chain facts; they are shown exactly and require review. An attacker can propose a different valid recipient, which must produce a different displayed address and digest—not an automatic cryptographic refusal of user intent.

References: [EIP-1186 eth_getProof](https://eips.ethereum.org/EIPS/eip-1186), [Ethereum Merkle Patricia trie documentation](https://ethereum.org/en/developers/docs/data-structures-and-encoding/patricia-merkle-trie/).

## Trusted inputs and what is not established

The trusted anchor is a tuple of chain ID, block number, block hash, state root and timestamp. The prototype assumes the entire tuple is authentic; it does not reconstruct a block header, validate its hash, verify consensus/finality, or establish chain history. A hash printed beside an untrusted root would not solve this problem. If an attacker controls enrollment or the anchor, the security claim no longer holds.

This lab accepts only chain 31337 and uses a 120-second maximum checkpoint age, with a supplied minimum block number. Trusted wall time is separate from relay data. Future-dated/stale checkpoints and checkpoints below that minimum are refused. These are experimental policy values, not a final Ethereum finality policy. Production finalized-root age and reorg behavior need an explicit design; a two-minute limit must not simply be transplanted to mainnet.

A persisted, rollback-resistant checkpoint store and an independently authenticated root source are still missing. The separate files and test processes are not independent devices. The tests demonstrate detection of a malicious relay relative to fixed trusted inputs, not elimination of all trust in RPC/host software.

## Review-to-sign path

The reviewer accepts canonical decimal strings for unsigned integers and fixed-width hexadecimal addresses/hashes, rejects unknown request fields, and limits inputs/proof sizes. The packet cannot provide UI labels or hidden executable instructions. Proposed values are normalized once, hashed once and stored in a recursively frozen review object. The display and confirmation use that same object.

Confirmation requires the exact full digest and rechecks checkpoint age and request expiry. An unverified/copied object, repeated confirmation or stale confirmation fails. This is an in-process correctness check, not authentication against a compromised host. The CLI outputs only an unsigned local review receipt. It reads no keys and does not submit anything.

In the automated test, an explicitly separate test-signing step takes the actual approved digest/context, checks that each test public key belongs to the proved current key set, signs with two fresh SLH keys, locally verifies each signature, and submits the unchanged request to the unchanged PQ-06 account. Receipt success, recipient balance changes, exact fee payment and replay refusal are checked. No existing keys are used.

## Displayed information and refusal policy

The terminal view shows full network/account/checkpoint/root, asset address, recipient, exact raw amount, exact fee/beneficiary, requested call budgets, epoch, both nonces, acceptance interval, pending-change state, profile/verifier/codehashes, full current public keys, proved balances, signing context and digest. It explains asset-failure nonce consumption and fee-failure rollback. It states that control invalidation does not revoke spending requests.

The reviewer refuses invalid proofs, inconsistent claims, unexpected runtime code, malformed/noncanonical numbers, unsupported assets, bad recipient/fee fields, out-of-policy call budgets, stale epoch/nonce, a pending freeze, invalid windows and insufficient balances at the checkpoint. The reviewer cannot promise asset success: token state, recipient behavior, balances, nonce, epoch and fees can change after the checkpoint.

Remaining software work: persistent encrypted signer/key handling, authenticated enrollment and root delivery, rollback protection, resumption after crashes, spending-revocation UX, human usability tests and a relay with refreshed simulation. A production GUI and hardware-backed approval channel are not provided by this terminal prototype.
