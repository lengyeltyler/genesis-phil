# Phil PQ-03 results — December 7, 2026

Completed the candidate control signing format, randomized control-state tests, and a same-host recovery rehearsal using real SLH-DSA signatures. This advances the no-assets research prototype; it does not establish production readiness or complete a physical offline-device test.

## Signed-message decision

The control format is frozen as a **versioned research candidate** in `SIGNING-SCHEMA.md`, with three public interoperability vectors. It binds chain, account, active configuration/profile, epoch, control lane/nonce, acceptance window, action and payload. New-key possession uses a separate context and binds the exact proposal and key slot. Propose, replace and cancel have distinct payloads/actions. Pending IDs identify the exact signed proposal, even when the next keys are unchanged.

This adds explicit controls absent from PQ-02: signature expiry, exact previous-pending identity, and permanent retirement of removed keys. Retained current keys are permitted with fresh possession proofs. Retirement is a candidate policy; there is no reversal path. Profile changes, transfers, relay fee terms, production backup encoding and human signer confirmation remain outside this format's frozen scope.

## Transition checks

Three deterministic seeds exercised **360 attempts**: **36 accepted local transactions**, **324 rejected calls**, and **6 completed key activations**. Every rejection checked the expected reason; every step compared contract state with the test model. These tests use an intentionally forgeable signature double to isolate control logic, so they are not cryptographic fuzzing or a formal proof.

**10 additional targeted checks** covered inclusive expiry endpoints, not-yet-valid and expired messages, same-configuration replacement with a new ID and restarted delay, stale pending ID, one-second-early versus on-time activation, changed verifier codehash, and attempts to reenroll retired keys. Public ABI vectors cover propose, replace and cancel. The canonical proposal was also encoded by independently assembling its 32-byte ABI words.

With the real SLH verifier, **12 mutations were rejected**: one per each of the 11 encoded envelope fields, plus an incorrect signing context. The unmodified signature was accepted. This demonstrates the tested message binding, not comprehensive cryptanalysis.

## Recovery rehearsal

The original main-device signer (slot 0) was not used. Two fresh child processes restored encrypted test backups for slots 1 and 2 and approved the replacement. Three other restored signers produced the next keys' possession proofs. Every signer recomputed the structured request and verified its generated signature before returning it. Wrong-password restoration and a modified request with a stale digest were rejected.

| Measured local transaction | Gas |
|---|---:|
| Proposed replacement with two approvals and three proofs | 8,337,540 |
| Activated keys after the simulated 48-hour delay | 132,766 |

The increased activation cost relative to PQ-02 includes permanent retirement records for removed keys. Signature-dependent proposal gas varies between runs. These remain local Osaka measurements with a 16,777,216 gas cap, not worst-case guarantees or mainnet forecasts.

All six keys were generated for this test. Creating processes exited before later restoration/signing processes ran. No plaintext private key was returned to the parent; encrypted backups and random passwords stayed in memory and are omitted from the output packet. No user key, asset or public network was used. Same-host process separation is not physical isolation, and buffer overwrites do not guarantee secure erasure.

## What remains before custody

The next major gate is a real device ceremony: an independently controlled signer must verify authenticated account state, show the decoded instruction on a trusted display, restore its backup, sign, and confirm activation with a defined finality policy. This requires physical devices and human review that the process simulation cannot supply. The lab backup KDF/container is not approved for user passwords or production storage.

Further required work includes broader verifier fuzzing, a compiled-path worst-case gas bound, production enrollment, profile migration policy, asset/fee/reentrancy behavior, and independent cryptographic/contract review. Checking a request against its supplied digest does not authenticate a malicious relay's request; independent state and human intent checks are still missing.

**Decision:** retain the two-of-three SLH-DSA architecture and take this explicit control schema into independent review and device prototyping. Do not treat these results as approval to accept funds. Claude reviewed the earlier architecture, not PQ-03 code or results.

## Reproduction and sources

The packet includes PQ-01 through PQ-03 sources, pinned dependencies, public fixtures, vectors, raw results and a SHA-256 manifest. Follow `research/pq-03/README.md`; run from PQ-01 so the pinned toolchain is reused. Existing development dependency advisories remain unresolved. Production Phil files were not modified; nothing was pushed or deployed publicly.

The encoding follows the [Solidity 0.8.28 standard ABI](https://docs.soliditylang.org/en/v0.8.28/abi-spec.html). The signature profile is [FIPS 205 SLH-DSA](https://csrc.nist.gov/pubs/fips/205/final), used here in pure mode over a Keccak envelope digest. This composition and implementation are not NIST certification.
