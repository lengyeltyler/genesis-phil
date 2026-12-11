# Phil PQ-05: reproduced review findings and hardened control prototype

Completed 2026-12-07. Changes are confined to a new no-assets research harness. PQ-03, Claude's original review, and production Phil source remain intact. No public deployment, push, merge, funds or user keys were involved.

## What changed

- Deployment rejects missing verifier code, EOAs and runtime hash mismatch against an explicit expected hash.
- Control approvals have a provisional maximum one-hour acceptance window.
- A new two-of-three nonce-invalidation action revokes unsubmitted control requests without initiating a freeze. During a pending change it preserves that change's exact ID, configuration and deadline.
- Schema/context version 2 separates the new actions from prior approvals. Four public signing vectors are supplied.
- The new SLH verifier explicitly clears unused low bits of 16-byte hash results. Its algorithm remains SHA2-128s.

Two-of-three authority, the 48-hour change delay and existing cancellation/finalization semantics remain. No guardian, emergency escape or weaker quorum was added.

## Validation completed

1. Reran Claude's complete offline review suite in a scratch copy, preserving its original logs. Its clean-room crypto checks, bytecode tests, reported scenarios and gas-model calculation reproduced. Its custom EVM is not a conformance-tested Ethereum client.
2. Reran PQ-03 on the Mac's Hardhat environment. All 360 randomized attempts, targeted checks and simulated recovery completed again; original saved results were not overwritten.
3. Ported the review's key scenarios into Hardhat and tested the new fixes, including **66 precise rejection assertions**. This count includes repeated race checks, not that many distinct attack classes. Added the missing wrong-configuration finalization case.
4. Both v1 and v2 sustained twenty alternating quorum replacements without activation, approximately forty simulated days frozen. A later cancellation clears the freeze. A compromised quorum remains fully authoritative; availability under competing quorums is not guaranteed.
5. Reproduced all three historical gas receipts exactly on Hardhat: **1,694,192**, **2,593,644**, and **12,889,344**. The latter two are deliberately invalid synthetic workloads, not valid signature authorizations.
6. The masked verifier's variable-message adapter matched all **14 NIST pure-mode samples**. Original and masked fixed-message verifiers agreed on **157 differential cases**: six valid fixtures, 150 deterministic mutations and an oversized context. Additional fixed-message malformed-length checks passed in the control runner.
7. Real SLH signatures revoked a withheld request and completed a new proposal/activation using recovery slots 1 and 2, omitting slot 0. Old-schema approval signatures and malformed lengths were rejected.
8. Four v2 signing vectors matched a separate Python encoding using Claude's ABI/Keccak implementation with a new Codex-written v2 adapter. This is additional code-level evidence, not a new Claude review of PQ-05.
9. A local opcode gate found no specified storage, delegation, creation or unsafe-call opcodes in the new verifier. Source review confirms direct SHA-256 precompile calls; opcode absence alone is not a complete dependency proof.

## Measured costs and tradeoff

| Local operation | Receipt gas |
|---|---:|
| Two-signature nonce invalidation | 3,527,516 |
| Five-signature key-change proposal | 8,539,773 |
| Delayed activation | 132,842 |
| Original verifier, saved single-signature fixture | 1,694,192 |
| Masked verifier, identical fixture | 1,739,510 |

Explicit cleanup added **45,318 gas (about 2.67%)** to that fixture. It removes reliance on compiler cleanup at a measurable cost. Random-signature control gas varies by run; no worst-case guarantee follows from these receipts. The profile/codehash changes because verifier bytecode changed.

## Conclusions from Claude's review

The deployment and revocation concerns led to concrete fixes. The competing-quorum scenario is now explicit and tested, with the original authority boundary preserved. The high-severity design finding is not claimed fixed against quorum compromise.

Claude's roughly 13.25-million-gas estimate remains an estimate. Its script fits a line to ten signatures and adds a heuristic margin. Our rerun estimated 13,251,546 on old bytecode; it does not prove a bound for every compiled path or for PQ-05. A rigorous maximum gas analysis remains open.

The prior twelve signature-mutation checks should be read as digest-sensitivity sanity checks. Contract/off-chain digest agreement and the independent encoders supply the evidence about field binding. The original report's cancellation/reproposal race had an intervening unfrozen state; our replacement-only experiment tests continuous freeze directly.

## Remaining limits and next step

This is control hardening, not the transfer-capable wallet milestone. The next software step is to specify and test restricted ETH/token transfers, their separate nonce/envelope, failure behavior and relay fees, alongside authenticated account metadata and a human-review signing interface.

The one-hour window is a lab policy, not a claim about time since signing. Future-dated requests require signer-side freshness checks. Nonce invalidation must be included on-chain and can lose an ordering race. A caller-supplied expected verifier hash must come from a reviewed build; hash equality does not certify arbitrary code. Existing development dependency advisories remain unresolved.

Physical-device testing and independent security audits remain future assurance gates. Claude has reviewed PQ-01 through PQ-03; Claude has not reviewed PQ-05. No claim of production readiness or guaranteed quantum safety is made.

## Files and reproduction

`research/pq-05/README.md` documents the three local test commands. `SCHEMA-V2.md` defines the new candidate. `REVIEW-RESOLUTION.md` records each finding, evidence, and qualification. Raw results and scratch-run logs are in `results/`.

The attached packet includes PQ-01, PQ-02, PQ-03, PQ-05 and Claude's original review, with file hashes. JavaScript dependencies are excluded; the pinned PQ-01 lockfile is included. The separate physical preflight kit remains unchanged. No git commit or push was created.
