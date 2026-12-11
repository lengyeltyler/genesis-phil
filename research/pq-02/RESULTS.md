# Phil PQ-02 results — December 7, 2026

The isolated feasibility study passed the applicable published NIST sample vectors and exercised the complete same-profile key-change lifecycle using real SLH-DSA signatures. The initial proposal used **8,197,953 gas**, with delayed activation costing **61,100 gas** in a separate transaction. These results support continuing development research; they do not approve production custody.

## Published signature checks

All 14 external pure-mode SHA2-128s tests in NIST group 19 matched expected outcomes: 2 valid signatures accepted, 12 invalid signatures rejected. Noble independently agreed on every case. Messages ranged from 1 to 8,192 bytes and contexts from 0 to 255 bytes. The variable-message Solidity adapter also accepted all six saved PQ-01 positive fixtures.

These are sample-vector checks against [NIST ACVP sources pinned to commit c719d09](https://github.com/usnistgov/ACVP-Server/tree/c719d09ba78c58c8a2083f0967c23fafb2e088bc/gen-val/json-files/SLH-DSA-sigVer-FIPS205), not a certification or exhaustive proof. The chosen algorithm remains pure SLH-DSA-SHA2-128s under [FIPS 205](https://csrc.nist.gov/pubs/fips/205/final). Prehash and internal-interface groups are retained in the fixture but excluded from this verifier's scope. No SPHINCS- or leanSPHINCS compatibility claim is made.

## Complete same-profile key change

| Local transaction | Receipt gas |
|---|---:|
| propose: two current approvals plus three new-key proofs | 8,197,953 |
| replace pending proposal: five signatures | 8,255,180 |
| cancel: two current approvals | 3,384,958 |
| repropose after cancel: five signatures | 8,146,698 |
| permissionless delayed finalize, separate transaction | 61,100 |

The proposal includes two distinct current-key approvals and three new-key possession proofs, each signed over its own domain-bound digest. The account stores the exact pending configuration and activation time. Replacing a proposal resets the delay; cancellation requires two current keys; an unrelated relay successfully finalized after 48 simulated hours. This is a complete lifecycle in a no-assets research harness, not a complete wallet.

The 25 control assertions cover accepted operations/state, duplicate signers, duplicate new keys, account replay, wrong proof slots, missing proof, stale nonce, early activation, delay reset, cancellation, exact configuration, epoch increment, new keys, repeat activation, and stale epoch. Each rejection test checks the intended revert reason, preventing an unrelated gas failure from counting as a correct rejection. This count is not exhaustive coverage of the specification.

The final run used six freshly generated test keypairs, so signature-dependent gas changes between runs. The key-change signatures are generated in memory and not saved. No existing Phil keys, private keys or assets were used.

## Worst-case analysis and synthetic stress

For each WOTS layer, let S be the sum of 32 complements of message nibbles (0 ≤ S ≤ 480). Verification steps equal S + 45 − digitSum16(S). Exhaustive enumeration of these 481 possible checksum values gives a maximum of **510 steps per layer**, at S=480. Including FORS, tree paths, compression and message hashing gives an analytical bound of **3,825 SHA-256 invocations** for the fixed-size verifier. This is a bound on hash-call count, not total EVM gas, and does not establish that all seven layers attain their maxima together.

A deliberately incorrect stress variant executes 525 WOTS steps in every layer. One synthetic call used **2,593,644 gas**; five calls in a wrapper that continues after false used **12,889,344 gas**. Both returned the expected invalid result. The unchanged genuine verifier remained **1,694,192 gas** on the saved baseline fixture.

The stress batch fits below the **16,777,216** local limit specified by [EIP-7825](https://eips.ethereum.org/EIPS/eip-7825). It is NOT a proven gas upper bound: altered branches and compiler elimination of now-unused checksum work affect cost, and this batch excludes key-change storage and policy logic. Do not advertise guaranteed worst-case wallet gas based on this number.

## Decisions and remaining gates

1. Continue with standardized SHA2-128s and the existing two-of-three, delayed-control architecture. No evidence from this study requires changing it.
2. Keep proposal and activation as separate transactions, with signature checks at proposal time and exact configuration activation after the delay.
3. Keep direct relay feasibility as the working path; these costs do not establish ERC-4337 bundler compatibility.
4. Before implementing custody, freeze the production message encoding and verifier/profile policy, then run state-machine fuzzing, broader differential crypto tests, compiled-path gas analysis, and offline signing/recovery exercises.
5. Obtain independent cryptographic and contract review before holding funds. Claude reviewed the preceding architecture; Claude has not reviewed the PQ-02 code or results.

The harness has no transfers, assets, fees, production enrollment, algorithm replacement, or signing interface. Its freeze flag has been tested; enforcement on actual transfers remains future work. Domain separation is implemented in the experimental digest, but the final schema remains unfrozen. Same-family key rotation does not solve a broken hash/signature family. Current development-tool advisories recorded in PQ-01 remain unresolved.

## Reproduction and scope

Use `research/pq-02/README.md` in the attached packet. Source hashes, vector outcomes, runtime versions and receipts are saved in `research/pq-02/results/pq02.json`. The run uses solc 0.8.28, optimizer 200, viaIR, Cancun bytecode and Hardhat 2.30.0's local Osaka chain, with a 16,777,216 gas limit on every verification/control call. No public network or funds were involved. No production Phil source files were modified; only isolated research additions were made. No changes were pushed.
