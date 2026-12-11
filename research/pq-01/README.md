# Phil PQ feasibility study

This isolated study prepares the next Phil phase and records its first measurements. It does not implement a wallet, hold assets, send public-chain transactions or alter Sprint 6. The branch is `research/pq-01-feasibility`, based on `3565a0c7ddbf9634c226bdb7044b00be3b1a33ec`.

Read [SPECIFICATION.md](SPECIFICATION.md) for the proposed authority/recovery rules and [RESULTS.md](RESULTS.md) for measurements and limits.

## Reproduce

Requirements: Node 22 compatible with the pinned dependencies, Python 3, and OpenSSL 3.5+ exposing SLH-DSA-SHA2-128s. From this directory:

```sh
npm ci --ignore-scripts
npm test
npm run compare
npm run model
```

No RPC URL, existing wallet, browser profile or user secret is read. Hardhat runs in-process on chain 31337. Temporary OpenSSL test keys are created under a restricted `.tmp` directory and removed in a finally block. Noble test keys are generated in memory and overwritten after signing. Neither action guarantees physical secure erasure. These disposable test keys must never control real assets.

The study exchanges signatures between OpenSSL and noble, checks positive/negative cases in a deliberately unoptimized Solidity verifier, and measures local Osaka receipts for one, two, three and five independent checks. The five-check case represents the signature count of two approvals plus three replacement-key possession proofs; it is not a complete control operation. Public-only fixtures are saved to `results/public-fixtures.json`. Fresh test inputs mean gas and timings change between runs. Package versions and source digest are recorded in `results/study.json`.

`authority_model.py` explores a bounded abstract model using ideal signatures. It is not a proof of Solidity code. Its output describes the bounds and assumptions.

## Files

- `SLH128sStudy.sol`: verification-only experiment, no asset or authority logic.
- `SLH128sScratchStudy.sol`: same profile with reusable hash scratch memory and word-sized copying.
- `compare.cjs`: replay public fixtures against both variants, check context boundaries and malformed inputs, then measure identical batches.
- `VerificationBatchStudy` in the same file: count-of-verifications harness, not a multisig implementation.
- `study.cjs`: interoperability, negative cases, desktop timing and local gas measurements.
- `authority_model.py`: executable specification and bounded state exploration.
- `results/`: measured data and public test fixtures; no private key material.
- `package-lock.json`: pinned reproducible package resolution.

## Next research unit

Add published ACVP vectors and differential fuzzing; establish worst-case bounds; specify and measure the complete largest control path. Then qualify fork-specific accounting and real offline devices. The first scratch-memory optimization is measured, but is not a production verifier. Do not start a custody contract or public deployment until feasibility and the remaining specification gaps have been reviewed.

The recorded December 3 baseline used Hardhat 2.28.4 and ethers 6.16.0. The December 7 comparison uses Hardhat 2.30.0 and ethers 6.17.0 and reproduces the readable baseline gas exactly on the same fixtures. The current lockfile still has research-toolchain advisories; see `results-audit.json`. No vulnerable tooling is being packaged as a wallet runtime.
