# Phil PQ research results

Updated December 7 2026. The specification and first feasibility milestone are complete. The overall research phase remains open; no custody wallet has been implemented or deployed.

## Main finding

Standardized SLH-DSA-SHA2-128s signatures can be verified in this local Ethereum experiment. Reusing hash scratch memory and replacing byte-by-byte copies reduced the measured two-signature verification transaction by **66.4%**, without changing the algorithm, key size, signature size or security parameters.

This establishes a useful implementation direction. It does not establish affordability, worst-case wallet gas, an audited verifier, or a safe public release.

## Same-fixture gas comparison

Measured local Osaka transaction receipts, chain 31337. Compiler solc 0.8.28, viaIR, optimizer 200 runs, Cancun-target bytecode. Toolchain: Hardhat 2.30.0 and ethers 6.17.0. A fresh replay reproduced the readable December 3 baseline gas exactly.

| Independent signatures checked | Readable initial verifier | Scratch-memory verifier |
| --- | ---: | ---: |
| 1 | 5,030,237 | 1,694,192 |
| 2 | 9,959,199 | 3,348,844 |
| 3 | 14,852,753 | 4,988,484 |
| 5 | Failed with 16,777,216 gas available | 8,259,442 |

The one-signature row calls the verifier directly; multi-signature rows include a batch harness and external verifier calls. Every successful measurement first checks that verification returned true. The batch contract has no keys enrolled, quorum policy, replay nonces, custody, transfers, fees or recovery state. These are verification-only transaction costs, not wallet fees.

Five checks approximate the count required for two current-owner approvals plus three new-key possession proofs. The optimized sampled batch fits the EIP-7825 transaction cap. The readable variant failed at that budget with an uninformative revert; we do not claim a traced exact out-of-gas instruction. A complete control transaction and its worst case are still unmeasured.

The tests use the same saved public keys/signatures for both variants. Scratch-memory source hash: `0x23380792766f0e8d66eb005583192756f5b89867eb322350036f268636941060`. Fixture SHA-256: `0xe4ef4f17eb9cee4db0e5fb4a35e546d450f584045c432c3f728d0e7e31d3d008`. Full source hashes, toolchain and receipt details are in `results/comparison.json`.

## Cryptographic checks

- OpenSSL-generated signatures were accepted by noble, and noble-generated signatures were accepted by OpenSSL.
- Both local EVM implementations accepted the stored noble and OpenSSL signatures.
- The comparison passed **84 verifier assertions**, including positive inputs, wrong messages/keys/contexts, truncated/appended signatures, 24 deterministic byte mutations, and valid contexts of lengths zero and 255; 256-byte contexts were rejected.
- The original study recorded 26 interoperability and negative-check entries. These overlap the comparison coverage; they are not an independent security sample of 110 cases.
- Profile: FIPS 205 SHA2-128s; 32-byte public key, 7,856-byte signature; pure-mode API with the explicit study context. This is not SPHINCS- or the smaller draft 128-24 profile.

Generated inputs and independent implementation interoperability are useful checks, but do not replace published ACVP vectors, extensive differential fuzzing or a cryptographic implementation audit. The Solidity verifier is new research code. Its specialized API accepts a 32-byte study message, not arbitrary production application messages.

## Signing performance

The December 3 Apple M2 desktop sample measured a median noble signing time of **1.130 seconds** across five freshly generated keys. One OpenSSL CLI signing operation took **0.189 seconds** including process overhead. These are small local samples, not mobile or offline-device performance claims. Setup, keygen and verification timings remain in `results/study.json`.

## Recovery and authority model

The executable abstract model passed its targeted cases and explored **219 state/time pairs and 6627 transitions to depth 7**, under ideal-signature assumptions. It checks distinct quorum, rejection of single-key authority, recovery using any surviving pair, freeze behavior, exact delayed finalization, control/spend nonce separation, stale-epoch rejection and possession of replacement keys.

The model does not represent EVM execution, cryptographic forgery, gas, asset callbacks, relay fees or blockchain reorganizations. It is an executable specification, not a formal proof of a wallet contract. See `results/authority-model.json` for its scope.

## Decisions and open work

1. Keep standardized SHA2-128s as the feasibility baseline and maintain the two-of-three policy. Optimization did not require weaker parameters or fewer approvals.
2. Keep direct relaying as the first submission path. These verifier costs do not establish ERC-4337 validation eligibility.
3. Add published ACVP vectors, broader deterministic differential cases, adversarial-input analysis and a conservative worst-case bound.
4. Freeze the exact operation/profile encoding and key-replacement proof transcript before custody implementation.
5. Measure a complete control operation, including all possession proofs and state changes, under the appropriate fork configurations.
6. Test real offline signers, independent backups, one-key loss and recovery without Phil servers.
7. Obtain specialist cryptographic and contract review before any production deposits.

Glamsterdam numbers in the raw results are **calldata floor components only**. No full Glamsterdam execution/state repricing has been emulated. A calldata floor is not additive to the ordinary execution path. The earlier December 1 network announcement is historical context, not a newly verified December 7 deployment-status claim.

## Toolchain and handling

The research dependencies remain isolated from Phil's baseline. After non-breaking dependency updates and audit remediation, the December 7 package audit still reports 4 high, 3 moderate and 12 low advisories in the toolchain/dependency tree. The full report is `results-audit.json`. This package is not a production runtime; remaining dependency issues must be resolved or reviewed before broader use. No public RPC, user key or real asset was accessed.

Public fixtures contain only public keys, messages and signatures. Disposable OpenSSL test-key files were removed. Existing Phil files remain unchanged. Work is on the isolated local branch `research/pq-01-feasibility`; nothing was pushed or deployed.

## Evidence and reproduction

Read `SPECIFICATION.md` for authority and recovery details and `README.md` for commands. Run `npm ci --ignore-scripts`, `npm test`, `npm run compare`, then `npm run model`. A new `npm test` generates fresh disposable fixtures, so resulting timings and gas differ; `npm run compare` alone replays the saved public fixtures.

Sources: [FIPS 205](https://csrc.nist.gov/pubs/fips/205/final), [OpenSSL SLH-DSA](https://docs.openssl.org/3.6/man7/EVP_SIGNATURE-SLH-DSA/), [EIP-7825](https://eips.ethereum.org/EIPS/eip-7825), [EIP-7623](https://eips.ethereum.org/EIPS/eip-7623), [EIP-7976](https://eips.ethereum.org/EIPS/eip-7976).

Claude's three-round endorsement applies to the December 3 planning baseline. The December 7 code and optimization results have not been reviewed by Claude or an independent auditor.
