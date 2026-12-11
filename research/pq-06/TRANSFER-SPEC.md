# PQ-06 transfer candidate — lab only

This adds asset behavior to a new account derived from the PQ-05 control design. It is not an approved wallet or deployment release. Only the in-process local chain and disposable test balances are used.

## Supported actions and authority

Two distinct current keys authorize each transfer. Only native ETH and one constructor-pinned ERC-20 address/runtime codehash are accepted. There are no approvals, arbitrary call destinations/data, permits, general ERC-1271 signatures, NFTs, bridges or account-abstraction integration. The token call is exactly `transfer(address,uint256)`; the ETH call carries empty calldata. Amount must be positive; recipient cannot be zero or the account itself.

Control envelope v2 and its nonce remain unchanged. Spending uses lane 2 and its own monotonic nonce. A control nonce invalidation does not revoke spending requests. An epoch change invalidates all old-epoch spending requests. This milestone does not add a spend-nonce invalidation action; unsubmitted spending bundles expire or become stale through spending/epoch change. This must be clearly presented in any later signer UI.

All outgoing spending is blocked while a control proposal is pending. Cancellation restores availability; finalization installs keys and advances epoch. Incoming ETH is accepted even while pending. The shared reentrancy guard covers transfer, propose, cancel, invalidateNonce and finalize. The receive hook only accepts ETH and changes no authority state.

## Exact signed bytes

`H(label)` is Keccak-256 of exact UTF-8, without a terminator. `ABI` is standard Solidity `abi.encode`, not packed encoding. SLH signs the 32-byte digest in pure mode with exact context `Phil.PQ.Transfer.v1`.

```
payload = keccak256(ABI(
 bytes32 PAYLOAD_DOMAIN, address asset, bytes32 assetRuntimeCodehash,
 address recipient, uint256 amount, address feeRecipient, uint256 fee,
 uint32 assetGas, uint32 feeGas
))
```

PAYLOAD_DOMAIN is H("Phil.PQ.TransferPayload.v1"). For ETH, asset and assetRuntimeCodehash are zero. For the supported token, use its pinned address and runtime codehash. Payload encoding is 288 bytes.

The outer envelope uses these ordered ABI fields (352 bytes):

| Field | Type | Value |
|---|---|---|
| domain | bytes32 | H("Phil.PQ.TransferEnvelope.v1") |
| chainId | uint256 | Execution chain |
| account | address | Exact account |
| configuration | bytes32 | Existing configuration commitment to ordered keys and verifier profile |
| epoch | uint256 | Current epoch |
| lane | uint8 | 2 |
| nonce | uint256 | Current spending nonce |
| validAfter | uint64 | Inclusive earliest acceptance timestamp |
| validUntil | uint64 | Inclusive latest acceptance timestamp |
| action | uint8 | 1, restricted transfer |
| payload | bytes32 | Commitment above |

The acceptance interval is at most 3,600 seconds and must contain block.timestamp. This is not proof of how recently a signature was created. Signer-side trusted time and state remain future work.

## Fee policy

The owner signs an exact native-ETH fee and an exact beneficiary. Any sender can relay; the fee is not automatically payable to msg.sender. Changing the beneficiary, amount or gas budgets invalidates approval. Zero fee requires zero beneficiary; positive fee requires a nonzero beneficiary other than the account. No percentage, variable gas-price reimbursement or unsigned fee adjustment is allowed.

On asset success, pay the signed fee. On accepted asset failure, pay no wallet fee. If an asset transfer succeeds but fee payment fails, revert the entire outer transaction, undoing asset effects, logs and spending nonce. The submitter still bears network gas. That signature can be retried while otherwise valid because the reverted transaction did not consume its nonce.

## Failure and rollback semantics

| Outcome | Asset effects | Spend nonce | Control nonce | Wallet fee |
|---|---|---|---|---|
| Invalid authorization, unsupported asset, frozen or insufficient outer execution gas | None | Unchanged | Unchanged | None |
| Accepted ETH/token call fails | Rolled back | Consumed | Unchanged | None |
| Asset and fee succeed | Committed | Consumed | Unchanged | Exact signed fee |
| Asset succeeds, fee fails | Entire transaction rolled back | Unchanged | Unchanged | None |

After authorization, nonce is consumed before interactions. A self-only external asset executor creates a separate rollback boundary: a token that changes balances and then returns false cannot keep those changes while the outer request reports failure. Its revert is caught as a failed transfer. Asset-call output is limited to 32 copied bytes; the self-call and fee-call copy no return data. Failure events contain digest, consumed nonce and success=false, rather than unbounded attacker-provided revert strings.

ERC-20 acceptance requires exactly 32 return bytes encoding integer 1. False, empty, oversized, malformed return, revert or exhausted gas is failure. No-return and fee-on-transfer tokens are not supported. A token can still lie by returning true or change semantics through external dependencies/state: return-value checks and codehash pinning alone do not establish honest asset semantics. Production token support needs explicit review; the mutable adversarial fixture is a test tool only.

## Gas limits and remaining proof obligation

Signed assetGas must be 10,000–500,000; feeGas 10,000–100,000. These are requested CALL gas values; Ethereum's value-transfer stipend also applies. The inner executor receives assetGas plus a 60,000 reserve. Before nonce consumption the outer function checks an EIP-150 allowance, twice feeGas and a 60,000 bookkeeping reserve. The executor checks another EIP-150 allowance plus call overhead before calling the asset. These constants are conservative lab choices tested at selected boundaries, not a formal bound valid under every fork.

Each spend signature verifier call is capped at 3,000,000 gas and accepts only an exact 32-byte true result. This fails closed, but a full proof that every valid signature fits this budget is outstanding. Earlier fitted gas estimates are not such a proof. If the entire transaction runs out of gas, Ethereum rolls back all effects, including the nonce; the consumed-failure rule applies only when the outer transaction completes.

## Remaining integration work

Authenticated account/profile metadata, trustworthy signer display and human confirmation, production backup handling, spend-request revocation UX, relay service, broader property testing, precise gas bounds, token review and external audits remain unimplemented. Physical testing does not block these software tasks. The contract code itself is not a network allowlist; local-only scope is enforced by the test runner and operating procedure, not an on-chain chain-ID restriction. Do not deploy it or accept deposits.
