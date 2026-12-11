# PQ-06 reproduction

From `research/pq-01`, using its existing pinned dependencies:

```sh
node ../pq-06/run.cjs
python3 ../pq-06/check_vectors.py
node ../pq-06/control-regression.cjs
```

No public RPC, user key or real asset is used. The runner compiles with solc 0.8.28, viaIR, optimizer 200 and Cancun bytecode, then executes on local Hardhat Osaka with a 16,777,216 gas cap. Dependencies/advisories are inherited from PQ-01; this milestone does not remediate or update them.

`ControlV6Study.sol` copies PQ-05 and adds a shared reentrancy guard without changing its signed control schema. `TransferStudy.sol` adds the restricted spending lane and rollback behavior described in `TRANSFER-SPEC.md`. `Adversaries.sol` supplies intentionally unsafe local fixtures, including public mint/configure methods. They are not production tokens or wallet components.

Most adversarial cases use the explicitly forgeable mock verifier to isolate execution semantics. Actual SLH two-of-three signatures separately authorize ETH and token transfers, including exact beneficiary payments and replay rejection. Fresh test secrets stay in process memory and are overwritten where possible; no secure-erasure claim is made. Signing vectors contain only public metadata and digests.

The Python vector check uses Claude's independently written ABI/Keccak implementation with a new Codex adapter. Claude has not reviewed PQ-06. This is not an independent audit.

Rejected requests use precise static-call revert checks; fee-rejection cases additionally submit local reverting transactions and verify asset/nonce rollback. Accepted failure cases assert false return/event, consumed spending nonce, unchanged control nonce, no fee and rollback of asset balances. Reentrancy fixtures cover ETH receiver, token and fee-recipient callbacks, including a valid signed control invalidation that must be blocked inside an outgoing transfer.

Results are in `results/pq06.json`; public ETH/ERC-20 byte vectors and an independent encoding check are adjacent. Mock gas costs are not real signature costs. Fresh signature-dependent real gas varies by run. No claim of general token support, worst-case gas coverage, physical isolation or production custody readiness is made.

The control regression runner adapts the PQ-05 cases to ControlV6Study, checking the new shared guard did not change the prior control semantics. Results are separate from transfer results; counts are not aggregated into distinct attack classes.
