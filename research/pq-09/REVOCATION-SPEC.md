# PQ-09 spending revocation — local research candidate

A new account subclass adds `revokeSpend` to the unchanged PQ-06 transfer implementation. Existing deployed/previous experimental accounts are not upgraded. No funds or production wallets are migrated.

## Operation and authority

Two distinct current keys authorize revocation of the current spending nonce. The request contains exactly epoch, nonce, validAfter and validUntil. It has no recipient, asset, amount, target nonce, arbitrary calldata or wallet-paid fee. The method increments spending nonce by exactly one and emits `SpendRevoked(digest, oldNonce, newNonce)`.

Control nonce, keys, epoch, balances and pending key-change ID/configuration/deadline remain unchanged. Revocation is allowed while transfers are frozen, but never cancels or bypasses that freeze. No extra recovery authority or single-key veto is introduced. The relay submits at its own network-gas expense; there is no wallet reimbursement path.

A one-hour maximum validity window, exact current epoch/nonce and shared reentrancy guard apply. Verifier codehash and two bounded 3,000,000-gas signature calls are checked. These budgets retain previous lab limitations; they are not a proof that every valid signature fits under every fork.

## Exact signed bytes

Use standard ABI, Keccak-256, and pure FIPS 205 SLH-DSA-SHA2-128s. Context is exact UTF-8 `Phil.PQ.SpendRevoke.v1`. H(label) denotes Keccak-256 of the label's UTF-8 bytes without a terminator.

```
payload = Keccak256(abi.encode(
  H("Phil.PQ.SpendRevokePayload.v1"), // bytes32
  nonce + 1                         // uint256
))
```

The 352-byte outer envelope has the same type sequence as the transfer envelope:

```
bytes32 domain = H("Phil.PQ.SpendRevokeEnvelope.v1")
uint256 chainId
address account
bytes32 activeConfiguration
uint256 epoch
uint8 lane = 2
uint256 nonce
uint64 validAfter
uint64 validUntil
uint8 action = 2
bytes32 payload
```

The active configuration commits current ordered keys and verifier profile. Transfer and control approvals are invalid for revocation; revocation approvals are invalid for transfers. A separate Python ABI/Keccak check verifies the public vector against the JavaScript/Solidity result.

## Ordering and confirmation

If revocation is accepted first, all transfers signed for that epoch and old spending nonce are stale. If a transfer is accepted first and consumes the nonce, the old revocation request is stale. Revocation does not undo a completed transfer or guarantee inclusion before a withheld bundle. A transfer whose outer transaction reverts does not consume its nonce under existing semantics, so a still-valid revocation may subsequently be accepted.

Only the current nonce is invalidated. Signatures for later nonces are not all invalidated by one request. The local reviewer only authorizes the proved current nonce, but external signing software could issue future-nonce signatures; no blanket future-bundle revocation claim is made.

The UI must distinguish requested, signed, submitted and confirmed revocation. A signed response or unsigned review receipt does not prove chain inclusion. Refresh authenticated state before permitting a replacement transfer at the new nonce. Finality/reorg policy remains a separate unimplemented production gate.

## Persistent signer policy

PQ-09 introduces separately versioned encrypted state/witness schemas; it does not silently import PQ-08 stores. Transfer intents are indexed by action, epoch and nonce. Revocation intents are indexed by action, epoch, nonce and digest. A changed transfer remains blocked at the same epoch/nonce, even when a revocation is also signed.

After a revocation intent is durably recorded, the signer stops returning the old cached transfer for that epoch/nonce. Already-released transfer signatures cannot be recalled. A refreshed revocation window can be signed at the same nonce because its only authorized effect remains the same one-step invalidation; it cannot move assets. Revocation cannot carry transfer fields or enter through the transfer-signing API.

This intentional action distinction prevents the prior generic conflict rule from blocking cancellation, without opening a second transfer authorization at the same nonce. Exact revocation responses remain cached/durable per digest. Ledger growth is bounded by the existing file-size cap; safe compaction/recovery and human UX remain unresolved.

## Proof-backed review

The new reviewer retains PQ-07 account/storage verification, trusted enrollment and checkpoint assumptions. The revocation view displays the account, exact nonce change, epoch, unchanged control/pending state, absence of asset movement/wallet fee, validity window, keys/profile, checkpoint and digest. It explains the inclusion race.

A valid proof of a pending key change may authorize review of revocation, while review of a transfer is still refused. No proof of available wallet ETH is needed to authorize revocation; the external submitter pays gas. Revocation packets include account/verifier proofs only and omit token balance/code claims, so a token-state dependency cannot block this no-asset action. User confirmation and current key membership are still required before the persistent signer releases a signature.

All publisher/witness limitations from PQ-08 persist, including undetected joint rollback of encrypted state and its local witness. No production consensus validation, independent anti-rollback device, external audit or physical testing has been completed.
