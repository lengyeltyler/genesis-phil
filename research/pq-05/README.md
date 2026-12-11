# PQ-05: review reproduction and control hardening

Research only, no assets or public deployment. This milestone addresses concrete Claude review findings without changing the two-of-three trust policy or implementing transfers.

From `research/pq-01` with its pinned dependencies:

```sh
node ../pq-05/run.cjs
node ../pq-05/verifier-check.cjs
python3 ../pq-05/check_vectors.py
```

The first command compiles original and new controls, ports Claude's R1–R5 scenarios into Hardhat, tests deployment/window/invalidation fixes, exercises competing quorum actors and correct/incorrect finalization, checks the verifier opcode set, and completes a real SLH nonce revocation and key rotation. The second command checks three exact historical gas receipts against Hardhat, reruns NIST pure vectors through a variable-message adapter of the masked verifier, and compares original/new verifiers on public fixtures and deterministic mutations.

All transactions use the local Hardhat Osaka chain, chain ID 31337, cap 16,777,216. Bytecode targets Cancun with solc 0.8.28, viaIR, optimizer 200. Random keypairs are generated only for the real signing test; secret arrays are overwritten in finally and never written to results. This is best-effort memory cleanup, not guaranteed erasure. Gas involving random signatures varies across runs.

Mock verifier signatures are forgeable and test state transitions only. Rejected operations are eth_call checks with precise expected revert reasons; accepted operations are local transactions. Constructor failures are checked through deployment simulation. No mock verifier may be used for real custody.

`SCHEMA-V2.md` defines the new control candidate and its limits. `REVIEW-RESOLUTION.md` records reproduced findings and disagreements. `RESULTS.md` presents current evidence. `results/claude-reproduction.log` and `results/pq03-hardhat.log` preserve fresh runs in scratch copies, leaving Claude's original logs and PQ-03 results untouched.

The opcode gate skips PUSH immediates and compiler metadata. It rejects state reads/writes and specified unsafe interaction opcodes. It does not prove all control-flow properties or STATICCALL destinations; the source only calls SHA-256 at 0x02. Run this gate again whenever verifier sources/compiler/settings change. It runs locally as part of the test command; no GitHub CI job has been installed or published.

Claude's gas script is named `t_gas_bound.py` but computes a fitted extrapolation with a heuristic residual margin. Its output is an estimate, not a proved worst-case bound. It was reproduced on original bytecode and is not a bound for PQ-05. The three historical gas values reproduce exactly on Hardhat; this validates those cases, not the whole custom interpreter.

To rerun Claude's original review without overwriting its evidence, copy `pq-review-claude` to a scratch directory and run its `run_all.sh` with `PHIL_RESEARCH` pointing to this packet's absolute `research` directory. Its scripts require the existing PQ-01 solc installation. Use the same scratch-copy approach for PQ-03, running its copied `run.cjs` from PQ-01.

Pinned PQ-01 dependency advisories remain unresolved. This milestone neither upgrades the toolchain nor removes user files/duplicate dependencies. No independent audit or physical-device testing is claimed.
