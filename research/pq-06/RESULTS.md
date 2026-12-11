# Phil PQ-06: restricted transfer milestone

Completed 2026-12-07. A new local research account can transfer test ETH and one pinned test ERC-20 under two-of-three SLH-DSA authorization. Spending has a separate nonce, signed recipient/amount/fee/gas limits, and explicit failure behavior. This is not a production wallet or public deployment.

## What works

- Real SLH signatures from slots 0 and 2 authorized an ETH transfer and an ERC-20 transfer through a separate relay account. Recipient and fee balances were checked, then replay was rejected.
- The pending control-change freeze now blocks actual outgoing transfers. Cancellation restores availability; activation invalidates old-epoch spend requests; new keys can spend.
- Spending consumes only the spending nonce. Control invalidation consumes only the control nonce and does not revoke a queued spend request.
- The owner signs an exact ETH relay fee and beneficiary. Relaying is permissionless; another sender cannot redirect that fee.
- The account accepts only ETH and the constructor-pinned token with the expected runtime hash. It exposes no arbitrary calls, approvals, permit signing or general ERC-1271 surface.

## Failure behavior tested

An accepted failed asset operation consumes its spending nonce, preserves the control nonce and pays no fee. Asset effects are rolled back inside a self-only execution call, including a token that writes balances before returning false. If asset delivery succeeds but fee payment fails, the entire outer transaction reverts, including asset effects and nonce.

| Local mock-authorized flow | Result |
|---|---|
| ETH success with fixed relay fee | success |
| ERC20 exact true return | success |
| ERC20 writes then false | accepted failure |
| ERC20 writes then revert | accepted failure |
| ERC20 no return | accepted failure |
| ERC20 oversized return | accepted failure |
| ERC20 out of gas | accepted failure |
| ETH receiver rejects | accepted failure |
| ETH receiver exhausts gas | accepted failure |
| ETH ignores oversized return data | success |
| insufficient ETH produces consumed failure | accepted failure |
| token cannot reenter authorized control | success |
| fee recipient cannot reenter authorized control | success |
| zero-fee transfer | success |
| maximum signed asset gas, fresh ETH recipient | success |
| new epoch keys can spend | success |

The mock signatures are deliberately forgeable; these 16 flows test execution/state semantics, not signature security. Reentrancy checks separately covered an ETH receiver, token, and fee recipient, including attempts to execute a valid signed control invalidation during transfer. All callbacks were blocked. Token and receiver exhaustion/oversized return tests check bounded interaction behavior, not every possible malicious contract.

There were **25 explicit rejection checks** for replay, wrong context, signed-field mutation, unsupported asset, changed token codehash, duplicated signer, invalid fields, insufficient execution gas, pending freeze, old epoch, direct inner execution and failed fee payment. Fee-failure checks also submitted reverting transactions and verified balance/nonce rollback.

## Cryptographic and regression evidence

The real SLH path used fresh, disposable test keys, with no private material saved in reports. Two public transfer vectors matched the contract digest and an independent Python ABI/Keccak encoder. Claude supplied that earlier encoder; the transfer adapter is new Codex work and Claude has not reviewed PQ-06.

The adapted PQ-05 control suite passed against the shared-guard control base, including **66 precise rejection assertions**, competing-quorum replacement scenarios, deployment checks, expiry, nonce invalidation and real SLH rotation. This confirms the tested prior behavior; it is not exhaustive regression coverage or a formal proof. Compromised-quorum authority and availability limitations remain unchanged.

## Measured gas

| Real two-signature local transfer, including signed fee | Receipt gas |
|---|---:|
| ETH | 3,282,502 |
| ERC-20 | 3,387,713 |

These are two samples with random signatures, not averages or upper bounds. The compiled account runtime is 9,702 bytes. Tests use solc 0.8.28, viaIR, optimizer 200, Cancun bytecode and Hardhat Osaka with a 16,777,216 transaction cap.

Each spend verifier call currently has a 3,000,000-gas cap. Execution reserves include allowances for EIP-150 and bounded external calls. These are tested lab budgets, not proved sufficient for every valid signature/input/future fork. An outer out-of-gas transaction rolls back the nonce as well as asset effects. A rigorous gas-bound analysis remains outstanding.

## Important limits

Only the adversarial lab token was used. Its unrestricted test mint/configuration controls are not production behavior. Exact true return plus a pinned codehash cannot prove honest token accounting or immutable dependencies. No-return and fee-on-transfer tokens are unsupported. Do not treat this milestone as general ERC-20 compatibility.

The existing control invalidation does not cancel spending bundles. A separate spending-revocation policy/UI remains open. Authenticated chain metadata, a human-review signer interface, backup UX and a relay service are also not implemented. The next useful software milestone is connecting those pieces to these tested transfer semantics, starting with trustworthy transaction review and stale-request handling.

No production Phil files were changed. All balances were on an in-process chain; no public network, real funds, user keys, push or merge was used. Previous PQ-01–PQ-05 sources/results remain intact. Physical-device tests and independent cryptographic/contract audits remain future assurance gates. Development dependency advisories inherited from PQ-01 are still unresolved.

## Reproduction

See `research/pq-06/README.md` for the transfer suite, independent vector check and control regression commands. `TRANSFER-SPEC.md` defines exact bytes and failure rules. Raw results, public vectors, logs and source hashes are included in the research packet. Dependencies are excluded; the pinned PQ-01 package/lockfile is included.
