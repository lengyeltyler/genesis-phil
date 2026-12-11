# Phil control signing format v1 — candidate freeze

December 7, 2026. Frozen for interoperable research implementations and review; not approved for production custody. Changes to any encoding, semantics or context below require a new version/domain and regenerated vectors. Scope is same-profile configuration changes and cancellation. This does not freeze the future asset-transfer, relay-fee, algorithm-migration or backup formats.

## Encoding and profile

`K(x)` means Keccak-256 of bytes, not SHA3-256. `H(label)` is K of the exact case-sensitive UTF-8 label with no terminator. `ABI(types; values)` means Solidity standard `abi.encode` of the ordered types and values, without a function selector. Never use packed ABI, JSON serialization, personal_sign, or an Ethereum signed-message prefix. All integers are unsigned; ABI words are 32 bytes, big-endian, zero-extended. Addresses are 20 bytes, left-zero-padded to an ABI word; bytes32 occupy one word. Fixed arrays have no length word.

All signatures use FIPS 205 SLH-DSA-SHA2-128s, pure external mode, signing exactly the 32 digest bytes. This Keccak-envelope composition is not the HashSLH-DSA prehash interface. Public keys are 32 bytes and signatures 7,856 bytes. Reject other lengths. Approvals use exact context UTF-8 `Phil.PQ.Control.v1`; possession proofs use `Phil.PQ.Possession.v1`. Never sign a digest supplied without decoding and recomputing its structured request.

```
profile = K(ABI(bytes32,bytes32,address,bytes32;
 H("Phil.PQ.VerifierProfile.v1"),
 H("FIPS205.SLH-DSA-SHA2-128s.pure"), verifierAddress, verifierRuntimeCodehash))

configuration(keys) = K(ABI(bytes32,bytes32,bytes32[3];
 H("Phil.PQ.Configuration.v1"), profile, keys))
```

Keys are ordered by slot 0,1,2, nonzero, pairwise distinct. A removed key is permanently retired in this candidate account. Retaining a currently active key is allowed and still requires its fresh possession proof. Proposed/canceled keys are not marked enrolled/retired solely by a proposal. The immutable verifier profile is fixed in this study: algorithm replacement remains a separate design/review gate. Production profile validation must independently establish statelessness and immutable dependencies; codehash alone is insufficient.

## Approval envelope

The signature message is the Keccak digest of these 11 ABI fields in this exact order:

| Field | ABI type | Meaning |
|---|---|---|
| domain | bytes32 | H("Phil.PQ.ControlEnvelope.v1") |
| chainId | uint256 | Execution chain ID |
| account | address | Exact account being controlled |
| activeConfiguration | bytes32 | configuration(current ordered keys), including active profile |
| epoch | uint256 | Current account epoch |
| lane | uint8 | Exactly 1, reserved control lane |
| nonce | uint256 | Current control nonce |
| validAfter | uint64 | Earliest proposal/cancel acceptance timestamp, seconds |
| validUntil | uint64 | Latest acceptance timestamp, seconds |
| action | uint8 | 1 propose, 2 replace pending, 3 cancel |
| payload | bytes32 | Action payload commitment below |

Encoded envelope length is exactly 352 bytes; SLH signs its 32-byte digest. Both time endpoints are inclusive. Require validAfter ≤ validUntil. On-chain block time determines acceptance. Offline time alone cannot prove the account state or chain freshness. Expiry limits submission of an approval, not later permissionless finalization of an already accepted proposal.

## Propose or replace

```
payload = K(ABI(bytes32,bytes32,bytes32,uint64,uint256;
 H("Phil.PQ.ChangePayload.v1"), configuration(nextKeys), previousPendingId,
 172800, currentEpoch + 1))
```

Action 1 requires previousPendingId=zero and no pending proposal. Action 2 requires previousPendingId equal the current nonzero pending ID. These distinctions are derived from previousPendingId in the study, not caller-controlled labels. Each new proposal/replacement needs two distinct current-slot approval signatures and all three next-key possession proofs. Signer slot indices are uint8 values 0..2, supplied alongside signatures, with no duplicates.

The accepted approval digest becomes the new pending ID. Store its exact next configuration and `readyAt = acceptingBlockTimestamp + 172800`. Increment control nonce once, keep old keys authoritative, and derive the freeze flag from pending presence. A replacement always resets the delay, including when proposing the same next keys. The nonce and previous ID make its identifier different. There is no wallet-paid control relay fee in this format; the external submitter pays gas.

## Possession proof

For each next slot i (uint8 0..2):

```
proofMessage = K(ABI(bytes32,bytes32,uint8;
 H("Phil.PQ.Possession.v1"), proposalApprovalDigest, i))
```

Sign with nextKeys[i] and the separate possession context. The proposal digest transitively binds the account, chain, old configuration, next configuration, epoch, nonce, window, action and delay. A proof cannot substitute for a current-key approval or a different new-key slot. This is proof of ability to sign; it does not prove physical independence or safe backup storage.

## Cancel and finalize

Cancellation action 3:

```
payload = K(ABI(bytes32,bytes32;
 H("Phil.PQ.CancelPayload.v1"), exactNonzeroPendingId))
```

Cancellation uses the current configuration/epoch/control nonce and two distinct current keys. On acceptance increment control nonce, clear pending ID/configuration/time and unfreeze. No new-key proofs or new keys authorize cancellation before activation.

Finalization is unsigned and permissionless: require nonzero exact pending ID, supplied ordered keys matching pending configuration, block time ≥ readyAt, and unchanged verifier runtime codehash. Retire removed old keys, install the exact keys, increment epoch once, preserve control nonce, clear pending state. Early, replaced, canceled, mismatched and repeated finalizations fail. The no-assets harness exposes a freeze flag only; enforcing it on transfers is still unimplemented.

## Signer review and recovery metadata

Before approval, a production signer must obtain independently authenticated account/configuration metadata, verify the profile and current key slots, reconstruct the digest, and display chain, full account address, action, old/new key fingerprints with full-key inspection, exact pending ID, time window, nonce/epoch, fixed delay, and the zero-wallet-fee rule. A trusted display must show the decoded values actually signed. Checking a relay-supplied digest against a relay-supplied request only detects inconsistency; it does not authenticate the request or prove user intent.

A recovery export needs this schema version, chain/account, verifier address/codehash/profile, ordered keys, backup version, and a way to authenticate fresh chain state without Phil servers. Exported nonce/epoch/pending state can become stale and must be checked. Do not discard previous backups based only on an unfinalized receipt. Finality/reorg policy, physical signer software, authenticated state retrieval, backup encryption/password parameters and human confirmation remain open production gates.

## Interoperability evidence

`results/signing-vectors.json` contains complete public inputs, ABI types/values/bytes, digests and possession digests for propose, replace and cancel. The runner compares JavaScript encodings with Solidity across randomized cases and independently assembles the static ABI words for the canonical proposal. The real SLH experiment rejects mutations of all 11 envelope fields and the signing context. These tests do not constitute an independent cryptographic audit.

Encoding reference: [Solidity 0.8.28 ABI specification](https://docs.soliditylang.org/en/v0.8.28/abi-spec.html). Algorithm reference: [FIPS 205](https://csrc.nist.gov/pubs/fips/205/final).
