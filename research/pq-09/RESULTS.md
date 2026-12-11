# Phil PQ-09: spending-request revocation

Completed December 8, 2026. The local prototype can now invalidate a withheld signed transfer using two distinct current keys. The persistent signer distinguishes cancellation from a conflicting new transfer, and the proof-backed reviewer explains the exact nonce change and inclusion race.

## What changed

A new `revokeSpend` action advances the current spending nonce by one. It moves no assets, pays no wallet relay fee, leaves control nonce unchanged, and preserves any pending key-change ID/configuration/deadline. It is allowed during a freeze without unfreezing transfers. The submitter pays network gas externally.

The action has its own signed domain, action tag and SLH context. It binds chain, account, active configuration, epoch, current nonce and a bounded validity window. It cannot carry a recipient or amount. Transfer/control signatures cannot substitute for revocation, and revocation signatures cannot authorize a transfer.

The new persistent signer stores transfer and revocation intents separately. It can sign a revocation after having signed a transfer at the same nonce, but still refuses a different transfer there. Once revocation intent is recorded, it stops reissuing the old cached transfer. A refreshed revocation time window is allowed because its only effect is the same one-step invalidation. Previously released signatures cannot be recalled.

Revocation review requires proved account/verifier state and the existing trusted-checkpoint assumptions. It does not depend on token proofs or token balances. The screen shows the nonce change, preserved pending/control state, zero wallet fee, exact keys/profile/checkpoint and digest.

## Validation

- A real two-signature transfer was produced from encrypted signer stores and deliberately withheld.
- Both persistent signers then authorized revocation at the same nonce. The local account advanced nonce 0 to 1 without changing its ETH balance or control nonce.
- The withheld transfer was rejected. Old proofs were refused after checkpoint refresh; new ETH and ERC-20 requests succeeded at subsequent nonces.
- **49 proof/review refusal cases** passed again. **24 persistent-signer scenarios** were exercised, including deliberate interruption/rollback negative controls inherited from PQ-08. This is not a claim that joint rollback is prevented.
- The dedicated mock-signature race suite passed **13 precise rejection assertions** and four behavior scenarios: revocation-first, transfer-first, revocation during a pending change, and authorized callback reentrancy.
- The callback carried a revocation for the nonce that becomes current inside the outer transfer, so rejection tests the shared guard rather than merely stale-nonce failure.
- An independent Python ABI/Keccak encoder matched the 352-byte public revocation vector.

Mock signatures test state semantics only. Real signatures separately exercise persistent review/signing, revocation and subsequent asset transfers. Test confirmations are automated; no human usability or physical-device study was performed.

## Ordering is a limit, not a bug hidden by the tests

If revocation is included first, the old current-nonce transfer is stale. If the transfer consumes the nonce first, the old revocation is stale and does not undo the transfer. A signature response is not evidence of completed cancellation. A fresh authenticated state check is required before the signer treats the nonce as advanced.

One revocation invalidates the current nonce, not every potentially pre-signed future nonce. The local reviewer only signs the proved current nonce. Censorship, transaction ordering, reorg/finality policy and compromised-quorum authority remain outside any cancellation guarantee.

## Measured local costs

| Real two-key operation | Receipt gas |
|---|---:|
| Spending revocation | 3,441,583 |
| Subsequent ETH transfer | 3,495,910 |
| Subsequent lab ERC-20 transfer | 3,422,807 |

These are random-signature samples on local Hardhat Osaka, not worst-case bounds or mainnet prices. Compilation uses solc 0.8.28, viaIR, optimizer 200 and Cancun bytecode, with a 16,777,216 transaction cap.

## Compatibility and next step

This is a new lab subclass/account, not an in-place upgrade of earlier immutable accounts. The updated signer has separately versioned encrypted state/witness schemas; no silent import of PQ-08 stores or migration of funds is implemented. Earlier milestone files and production Phil remain unchanged.

The next useful milestone is independent review of the combined transfer, revocation and persistence design, followed by a single local user-facing workflow with explicit requested/signed/submitted/confirmed states. The local-witness paired-rollback gap, two-file recovery behavior, trusted checkpoint publisher, production password/storage policy and real gas-bound proof remain unresolved. No real-funds readiness is claimed. Claude has not reviewed PQ-09.

## Reproduction and artifacts

`README.md` lists the end-to-end run, ordering tests and independent vector check. `REVOCATION-SPEC.md` defines exact bytes and policy. Raw public results, the review screen and source hashes are packaged. No private keys, passwords or encrypted signer backups are included; disposable private temporary files were removed after the run.

No public network, user assets, real keys, push or merge was used. Existing dependency advisories and audit/physical-testing requirements remain in effect.
