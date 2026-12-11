# Phil PQ-02: published vectors and key-change feasibility

Research only. These contracts hold no assets and are not approved for deployment or custody.

From the included `research/pq-01` directory:

```sh
npm ci --ignore-scripts
node ../pq-02/run.cjs
```

The script compiles with pinned solc 0.8.28, optimizer 200, viaIR, Cancun bytecode, then executes on Hardhat's in-process Osaka chain. Every call and transaction uses a 16,777,216 gas limit. No public RPC is used. Dependencies and lockfile are inherited from PQ-01. Its recorded development-tool dependency advisories remain unresolved.

Inputs: `fixtures/nist-128s.json` contains all SHA2-128s groups extracted from NIST ACVP signature verification samples at commit `c719d09ba78c58c8a2083f0967c23fafb2e088bc`; source URLs and SHA-256 hashes of the complete upstream files are embedded. Only external pure-mode group 19 is exercised. Prehash group 20 and internal-interface group 31 are intentionally excluded. This is a public sample-vector check, not NIST certification or exhaustive conformance validation.

`SLH128sVectorStudy.sol` changes the PQ-01 verifier's message argument from bytes32 to bytes so published variable-length messages can be tested. It otherwise preserves the verification algorithm. Six saved PQ-01 positive cases bridge this adapter to the fixed-message design. The key-change benchmark uses the unchanged PQ-01 fixed-message verifier.

`KeyChangeStudy.sol` is a benchmark harness with fixed verifier/address/codehash, three keys, two distinct current approvals, three independently bound new-key possession proofs, control nonce, epoch, pending configuration, 48-hour delay, replacement, cancellation and permissionless finalization. Signed digests bind chain, account, verifier, verifier codehash, epoch, nonce, action, configuration and possession-proof slot. The constructor receives trusted test keys; it does not implement a production enrollment ceremony. All new keys use the same profile. This is not an algorithm-migration implementation.

There is no spending, token execution, relay reimbursement, signing UI, offline device integration, independent spending nonce, or asset migration. `transfersFrozen()` only exposes the pending flag; actual transfer enforcement has not been implemented. The harness ABI and digest schema are experimental, not the final wallet specification.

`SLH128sStressStudy.sol` intentionally changes WOTS chains to start at zero, performing 525 steps per layer. It is NOT a valid verifier and returns false for the fixture. `StressBatchStudy.sol` deliberately continues after false to measure five full synthetic calls. Never use either for authorization. Compiler optimization and different branches mean measured stress gas is not a proven upper bound on the real verifier or full key-change transaction.

Control tests use six fresh random keypairs held in process memory, then overwrite the secret-key arrays in a finally block. No test private keys are saved. This is best-effort erasure, not a memory-erasure guarantee. Consequently key-change gas varies between runs. Published-vector and saved-fixture checks are deterministic. The script saves gas receipts, vector outcomes, source hashes, runtime versions and assertion counts in `results/pq02.json`.

Next gates: freeze the production message schema and configuration policy; fuzz state transitions and verifier inputs; establish a real gas upper bound on compiled production paths; exercise offline signing/recovery; obtain independent cryptographic and contract review before any custody deployment. Claude reviewed the preceding architecture, not these new experiments or results.
