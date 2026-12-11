# PQ-09 reproduction

From `research/pq-01`, with its dependencies and PQ-07's locked proof library installed:

```sh
node ../pq-09/run.cjs
node ../pq-09/race-tests.cjs
python3 ../pq-09/check-vector.py
```

The main runner extends the PQ-08 proof/persistence regression with an actual withheld two-signature transfer, real two-key spending revocation from encrypted stores, refreshed checkpoint verification and subsequent ETH/token spending. It uses disposable keys/passwords and removes its private temporary stores/backups in finally. Only public artifacts are delivered.

The dedicated race suite uses explicitly forgeable mock signatures to isolate nonce/state ordering. It tests revocation-first, transfer-first, replay/context/account separation, validity/quorum failures, revocation while a real pending configuration exists, and a receiver callback with a revocation signed for the NEXT nonce. That future-nonce callback would be valid after the outer transfer increments the nonce if the shared reentrancy guard were absent; rejection therefore is not merely a stale-nonce test.

The Python vector check uses Claude's separate ABI/Keccak implementation through a new Codex adapter. Claude has not reviewed PQ-09. Mock tests are not cryptographic tests, and automatic confirmation in `worker.cjs` is strictly a lab driver, never a production signing policy.

`TransferRevokeStudy.sol` extends prior Solidity source through compiler imports without editing it. `review.cjs` and `signer.cjs` are separate new versions so prior artifacts remain reproducible. The new encrypted signer schemas are intentionally not drop-in compatible with PQ-08; a real migration/import policy is not implemented.

No public network, existing wallet, user key or real asset is used. The test chain is Hardhat Osaka; bytecode targets Cancun with solc 0.8.28, viaIR, optimizer 200 and a 16,777,216 transaction cap. Existing dependency advisories, gas-bound uncertainty, trusted-publisher assumptions and paired-rollback limitations remain.
