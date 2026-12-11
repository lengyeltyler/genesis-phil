# Control schema v2 — PQ-05 research candidate

This supersedes PQ-03's v1 **for the new harness only**. Existing files and historical results remain unchanged. There is no deployed account migration and no production release.

The ABI envelope retains the same eleven fields/types and order from `pq-03/SIGNING-SCHEMA.md`. Its domain becomes `keccak256("Phil.PQ.ControlEnvelope.v2")`. Approval signatures use pure SLH-DSA-SHA2-128s with context `Phil.PQ.Control.v2`; possession signatures use context `Phil.PQ.Possession.v2` and possession-message domain `keccak256("Phil.PQ.Possession.v2")`. All strings are exact UTF-8 without a terminator. New vectors are in `results/signing-vectors-v2.json`. Version-1 approvals cannot authorize version-2 actions.

The profile/configuration/change/cancel substructure encodings remain v1: their meaning is unchanged. The active profile includes the actual new verifier address and runtime codehash. Explicit low-bit cleanup changes verifier bytecode/codehash, even though it preserves the signature algorithm.

## Approval acceptance window

`MAX_WINDOW = 3600` seconds, a provisional lab policy. For every propose, replace, cancel and invalidation:

- epoch and control nonce must match;
- validAfter ≤ validUntil;
- validAfter ≤ block.timestamp ≤ validUntil;
- validUntil − validAfter ≤ 3600;
- previousPendingId must equal the current pending ID (zero when none).

Subtraction occurs only after ordered endpoints are checked. The two existing inequalities imply `validUntil ≤ block.timestamp + 3600`; another equivalent check is unnecessary. Endpoints remain inclusive. This limits the acceptance window, not time elapsed since signing: a future-dated short window could still be signed long in advance. Production signers must apply an independently trusted clock/freshness policy and refuse inappropriate future dating.

Expiry is checked when submitting an approval. It does not prevent an already accepted proposal from finalizing after its 48-hour delay.

## Action 4: invalidateNonce

```
payload = keccak256(abi.encode(
    keccak256("Phil.PQ.InvalidatePayload.v2"), // bytes32
    exactPreviousPendingId,                  // bytes32
    currentControlNonce + 1                  // uint256
))
```

Action tag is uint8(4), using control lane uint8(1), the regular v2 envelope and approval context. Two distinct current keys must authorize it. Acceptance increments control nonce exactly once. It does not modify epoch, keys, pending ID, pending configuration or readyAt. It does not create a freeze when none exists and does not remove an existing freeze.

This revokes all unsubmitted control bundles using the old nonce. It does **not** cancel an already accepted proposal. To cancel one, sign the existing cancellation action with the current nonce. Invalidation is permissionlessly relayed, like other signed actions; withholding/censorship still affects availability. A previously signed bundle could win an ordering race before invalidation is included, so UI must confirm inclusion/state and handle that outcome explicitly.

## Verifier deployment

Constructor arguments now include `expectedCodehash`. Reject a verifier with `code.length == 0`, then require its actual runtime codehash to equal that expected value before storing the profile. Both EOAs and not-yet-deployed contract addresses are rejected.

The expected hash is an explicit deployment input for this research harness. This detects missing code and hash mismatch; it does not establish that a deployer supplied a reviewed verifier. A production factory/deployment tool must derive it from the independently reviewed frozen build and verify the resulting configuration. A matching proxy or malicious verifier is not made safe by this comparison.

## Authority and liveness

Two distinct current keys remain necessary. No single-key veto, new administrator, escape address, emergency override or change in transfer quorum is introduced. Quorum compromise remains outside the protection of two-of-three authority.

The delay can allow a still-honest quorum to respond to a mistaken or maliciously induced approval. It provides no guaranteed remedy once an adversary also controls a quorum. Competing quorums can indefinitely reset proposals. The replacement-only test demonstrates continuous freeze; cancellation itself clears freeze, so cancel/repropose sequences have an intervening unfrozen state. No liveness guarantee is claimed under competing authorized quorums or censorship.

Changed verifier code still fails closed. No fallback or bypass is added. On-chain asset transfers, transfer envelope, fees, production backup parameters, authenticated signer metadata and physical-device behavior remain outside this harness.
