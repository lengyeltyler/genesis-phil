# Phil PQ-01…PQ-03 review: software-only validation

Reviewer: Claude (Opus 5.5), December 7, 2026. This is an independent engineering review with reproduction. It is not a cryptographic or contract audit and does not replace one. No keys, funds, networks, pushes or production files were involved.

## 0. Sources reviewed and version confirmation

| Item | Observed |
|---|---|
| Local checkout HEAD | `3565a0c7ddbf9634c226bdb7044b00be3b1a33ec` on branch `research/pq-01-feasibility`, which matches the PR #1 head |
| GitHub `main` | `83d3b2388832ffb321b88f31d88a4dfd1bc0d80e`, matching your last check |
| GitHub PR #1 (`refs/pull/1/head`) | `3565a0c7…`, matching your last check |
| PQ research on GitHub | **None.** `research/pq-*` exists in neither `main` nor PR #1. PQ-01 is staged (`A`) locally, and PQ-02 through PQ-04 are untracked. Compatibility conclusions therefore rest on the local files only. |
| Source integrity | SHA-256 of `pq-03/ControlStudy.sol` (`f1ddde85…`) and `pq-01/SLH128sScratchStudy.sol` (`23380792…`) equal the hashes recorded in `pq-03/results/pq03.json`, so the recorded results correspond to the current sources. |
| Attachment | `Phil-PQ03-Research-Packet.zip` was **not** attached. Only the instructions text arrived. I reviewed the local checkout instead. |

Nothing in your checkout was modified. Review artifacts were added in a new directory, listed in the handoff (§7).

## 1. How the code was executed (and what that means)

Your Hardhat runners could not run in my environment. The npm registry returned HTTP 403 from both the cloud workspace and your VM. Your `node_modules` contains only the **darwin-arm64** Hardhat EDR engine, and the VM is Linux/arm64. Finder-duplicated `* 2.js` files also exist throughout `pq-01/node_modules`.

I built an independent path instead:

1. **Compiler:** your pinned `solc` 0.8.28 (`soljson.js`, `0.8.28+commit.7893614a.Emscripten.clang`), with the exact settings used by `run.cjs` (viaIR, optimizer 200 runs, evmVersion cancun). Runtime sizes match an independent compile in your VM: ControlStudy 5,285 B, Scratch verifier 2,531 B and Vector verifier 2,574 B.
2. **EVM:** a small new Python interpreter (`tools/evm.py`) implementing Osaka-relevant gas rules: EIP-2929 access lists, EIP-2200/3529 SSTORE and refunds, EIP-5656, EIP-7623 floor and the EIP-7825 cap.
   **Validation:** it reproduces your recorded receipt gas **exactly** for identical inputs: 1,694,192 (genuine verify), 2,593,644 (synthetic 525-step) and 12,889,344 (five synthetic).
3. **Crypto oracle:** a clean-room FIPS 205 SLH-DSA-SHA2-128s keygen/sign/verify in Python (`tools/slh.py`), written from the standard's algorithms. It shares no code with noble or the Solidity verifier. It passes NIST ACVP pure 14/14 and internal-interface 14/14, and it verifies all six of your PQ-01 noble/OpenSSL fixtures.

Every result below labelled *executed* came from this path and is reproducible offline with `run_all.sh`. **Mock-signature** and **real-crypto** tests are labelled separately.

## 2. Findings, ordered by severity

Severity reflects impact on the *candidate wallet design* once transfers exist, not on the no-assets harness today.

### F1. HIGH (design): The delay, freeze and replacement rules give no remedy against a 2-key compromise, and they let any quorum holder freeze the account indefinitely

*Where:* `ControlStudy.sol` L45–49 (propose/replace resets `readyAt`), L51–53 (cancel needs 2 current keys), L54–58 (permissionless finalize), L61 (`transfersFrozen`). Also `SIGNING-SCHEMA.md` L52 ("A replacement always resets the delay").

*Prerequisites and impact:*
- **(a) Theft: attacker holds 2 keys and the owner holds 1.** The owner cannot cancel because cancellation needs two keys. After 48 h anyone can finalize, which installs the attacker's keys. The delay buys detection time only, with no remedy. This is inherent to 2-of-3, but the current write-ups present the delay as a protection without stating its threat model.
- **(b) Copy: attacker copied 2 keys and the owner still holds all 3.** Both sides have a quorum. Each replacement resets the 48 h timer, and each cancel/repropose undoes the other side's move. No rule breaks the tie, and transfers stay frozen throughout. The attacker can keep the funds locked for ransom, at a gas cost of about 8.3 M per move. Whoever lands the last transaction before `readyAt` wins, so censorship or builder collusion decides the outcome.
- The delay *does* help in one case: a deceived or malicious approval where the owner still controls 2 honest keys. That is the real threat model it serves, and it should be written down.

*Reproduction (executed, MOCK signatures, compiled ControlStudy):* `tests/t_control_findings.py`, R1 and R2. R1 shows single-key cancel rejected (`quorum` / `signature`) and attacker keys installed after 48 h. R2 shows 20 replace/cancel rounds, 80 days elapsed, frozen throughout, nonce at 61 and zero finalizations.

*Why the existing evidence missed it:* the PQ-01 authority model checks safety properties only, to depth 7. It has no liveness property such as "the owner with a quorum can eventually unfreeze". PQ-03's randomized campaign uses a single honest actor.

*Options (your decision, not changed here):*
- (i) a 3-of-3 "lockdown" action that cancels the pending proposal and blocks 2-of-3 replacements for a cooldown period, or that rotates immediately;
- (ii) make an escape transfer to a pre-committed recovery address the one action allowed during a freeze;
- (iii) cap replacements per epoch, or require 3-of-3 to replace another proposal;
- (iv) accept the risk and document it explicitly.

Each option changes the threat model, so pick one before transfers are implemented.

### F2. MEDIUM: Signed approval bundles have no on-chain lifetime cap, and the only way to revoke them causes a freeze

*Where:* `ControlStudy.sol` L33–35 (any `validUntil` ≤ 2^64−1 accepted), L51 (cancel requires `pendingId != 0`). There is no nonce-invalidation method.

*Prerequisite:* a coordinator or relay holds a complete, unsubmitted bundle (2 approvals and 3 proofs). This is the normal situation in any multi-device flow where the user decides to abort.

*Impact:* the bundle stays valid until the control nonce moves. Moving the nonce requires a real proposal, which freezes the account for 48 h and then needs a cancel. The owner can still cancel the bundle after it is submitted, but only with 2 keys and within 48 h.

*Reproduction (executed, MOCK):* R3. A bundle with `validUntil = 2^64−1` is accepted after 5 years, and the ABI has only `propose`, `cancel` and `finalize`.

*Recommendation:* enforce `validUntil − validAfter ≤ MAX_WINDOW` (for example 1 h) and `validUntil ≤ block.timestamp + MAX_WINDOW` on-chain. Add a 2-of-3 `invalidateNonce` action that does not freeze. Signers should also refuse wide windows.

### F3. MEDIUM (at deployment): An account can be created pinned to a verifier address with no code, which bricks it permanently

*Where:* `ControlStudy.sol` L19–21. The constructor stores `v.codehash` without checking that code exists.

*Prerequisite:* deployment-ordering mistakes, counterfactual (CREATE2) account deployment before the verifier, or a wrong verifier address.

*Impact:* the pinned codehash is 0. Every action reverts. If the verifier is deployed later, its codehash no longer matches, so the account stays bricked. With assets this is a total loss.

*Reproduction (executed, MOCK):* R4. Before verifier deployment the action reverts with empty data. After deployment it reverts with `codehash`.

*Fix:* add `require(v.code.length > 0 && v.codehash == EXPECTED_VERIFIER_CODEHASH)` in the constructor or factory, with `EXPECTED_…` taken from the frozen profile.

### F4. LOW / informational: A changed verifier codehash bricks a pending proposal; codehash alone does not prove a dependency is safe

*Where:* L39 and L56. If the codehash ever differs, both `cancel` and `finalize` revert, leaving the account frozen with no exit (R5).

On mainnet the code cannot change after deployment under EIP-6780 unless the verifier was created and self-destructed in the same transaction. That makes this defence-in-depth rather than a live risk.

*Positive result (executed):* an opcode audit of the compiled verifier runtime finds only `STATICCALL` (5 sites, to the SHA-256 precompile) and `GAS`. It has no `SLOAD`/`SSTORE`, `CALL`, `DELEGATECALL`, `CALLCODE`, `CREATE*` or `SELFDESTRUCT`. This is the evidence that "codehash pinning" needs and that `SIGNING-SCHEMA.md` L20 says is missing.

*Recommendation:* add this opcode audit to CI as the profile-acceptance check. Pin the codehash in the profile, which you already do.

### F5. LOW (evidence quality): Several test claims prove less than they say

- *PQ-03 "12 real-signature binding rejections"* (`pq-03/RESULTS.md` L17; `run.cjs` L121–126). Each mutation changes the Keccak input, so the digest changes and SLH rejects the signature. This is guaranteed by construction and says nothing about whether the contract binds those fields. The real evidence for contract binding is `changeDigest()` equalling the off-chain digest. I confirmed that with a **second, independently written encoder** (`tools/control.py`), which matches all 3 published vectors and the contract. Relabel the 12 checks as "digest sensitivity sanity checks".
- *Randomized campaign coverage gaps* (from `pq03.json`): `finalize:configuration` is never exercised in any of the three seeds. Propose and replace are counted together, so replacement acceptance is not separately evidenced in the random runs; it is covered only by targeted tests. The mock verifier also accepts only 32-byte signatures, so length handling is untested in mock runs. Length handling is covered by my real-crypto tests: 7,855- and 7,857-byte approvals are rejected.
- *Single actor:* the campaign never models two parties who both hold a quorum, which is why F1 was not found.

### F6. INFO: The verifier's assembly helpers return values with dirty low bits

*Where:* `SLH128sScratchStudy.sol` L35, L47, L58 (`out := mload(p)` into `bytes16`). Every consumer either masks the value, shifts it out, or relies on compiler cleanup before `==` and conversions. My differential tests show correct behaviour.

Masking explicitly, `out := and(mload(p), MASK128HI)`, would remove the reliance on compiler cleanup at negligible cost. I found no memory-safety defect. Scratch writes stay above the free pointer, which is permitted for `memory-safe` blocks. The `mcopy` source lies below that pointer, and output lengths are fixed.

### Verified correct (no defect found)

- **FIPS 205 conformance of `SLH128sScratchStudy` / `SLH128sVectorStudy`**, checked line by line against the standard:
  - M′ = 0x00‖|ctx|‖ctx‖M, with ctx ≤ 255;
  - H_msg = MGF1-SHA-256 over R‖PK.seed‖SHA-256(R‖PK.seed‖PK.root‖M′), with m = 30;
  - digest split 21/7/2 bytes, with idx_tree mod 2^54 and idx_leaf mod 2^9;
  - FORS base-2^12 MSB-first extraction and global tree index t·2^12+idx, with parity preserved through shifts;
  - FORS_ROOTS T_k;
  - WOTS base-16 digits, checksum shifted by 4 and extracted as 3 nibbles, chain hash addresses, WOTS_PK T_len;
  - XMSS TREE addressing (keypair cleared, height j+1, index halving);
  - layer and tree transitions;
  - 22-byte ADRSc layout (layer 1 B, tree 8 B, type 1 B, three 4-byte words);
  - F/H/T padding: seed‖0^48‖ADRSc‖M;
  - signature length 7,856.
- *Executed (REAL crypto):*
  - compiled VectorStudy passes NIST pure 14/14;
  - compiled Scratch accepts all 6 PQ-01 fixtures;
  - compiled Scratch accepts signatures from my independent signer, so acceptance is not tied to noble;
  - 154/154 differential cases agree with the clean-room verifier, including ctx lengths 0, 255 and 256;
  - none of 150 random single-bit mutations (signature, pk, message or context) was accepted.
- *Control state machine, executed with REAL crypto (my signer, compiled contracts):*
  - full propose → freeze → finalize with slot 0 unavailable;
  - approval under the possession context rejected;
  - proofs swapped between slots rejected;
  - one-second-early finalize rejected;
  - replay after activation rejected;
  - old keys retired.
  - Finalize gas was 132,754 against your 132,766. The difference is one calldata zero byte, because the keys differ.
- **Encoding:** the envelope is exactly 352 bytes, and the possession proof binds slot order through the proposal digest (R6 is a negative control, so not a defect).

## 3. Corrections to claims and specification

1. **PQ-02 "synthetic 12.89 M … NOT a proven upper bound": too conservative.**
   - `SLH128sStressStudy` differs from the real verifier in exactly one line: it always runs 15 chain steps. That is 525 steps per layer, above the true maximum of 510.
   - All other work is input-independent. I measured verification gas as an exact linear function of WOTS steps, ≈568 gas per step with ≤ 311 gas residual over 10 real signatures.
   - With that fit, the **worst-case 5-signature proposal is about 13.23–13.25 M gas** (stable across two independent runs). That leaves about 3.53 M (21%) of headroom under the EIP-7825 cap of 16,777,216.
   - Honest signatures average about 1,870 steps per verification (99.99th percentile 2,190, against a maximum of 3,570), so real proposals land around 8.2–8.4 M.
   - Caveat: the bound holds for this bytecode under today's gas schedule. Any SHA-256 precompile or memory repricing in a future fork invalidates it, so re-run `t_gas_bound.py` per fork.
2. **The 510 / 3,825 derivation is correct.** Per layer, steps = S + 45 − digitsum₁₆(S) with S ≤ 480. The function is non-decreasing in S, so the maximum is at S = 480 = 0x1E0, giving 510. Total = 182 (FORS) + 1 + 7·(510+1+9) + 2 = 3,825.
   These are precompile *calls*, not SHA-256 compression blocks. T_len hashes 646 bytes, and precompile gas is word-based. Say "precompile calls" in the write-up.
3. **"48-hour delay" and "transfer freeze while pending"** should carry the F1 threat-model statement. The freeze is also a liveness lever for any quorum holder.
4. **`SIGNING-SCHEMA.md`:** add a maximum validity window, the nonce-invalidation action (F2), and the constructor and profile requirement that verifier code exists and is opcode-audited (F3, F4).
   L20's open item, "production profile validation must independently establish statelessness", can now cite the opcode audit as one mechanical check.
5. **PQ-03 README:** it says "Hardhat Osaka chain". Add that the bytecode targets `cancun` and executes under Osaka rules. Update the closing line "Claude has not reviewed these experiments", since this review now covers them.
6. **PQ-02 RESULTS item 1 ("continue with SHA2-128s"):** I agree, with the qualification in §4.

## 4. Profile assessment: is SHA2-128s still the right working profile?

Short answer: **yes, as the working profile for a final-standard deployment today.** Treat the NIST SP 800-230 draft `SLH-DSA-SHA2-128-24` as the main candidate for a planned profile migration, not a drop-in replacement. Nothing here is "best"; each option trades standard status, gas, size and signer cost.

| Option | Standard status | Sig bytes | EVM feasibility (assumptions) | Signer-side cost | Notes |
|---|---|---|---|---|---|
| **SLH-DSA-SHA2-128s** (current) | FIPS 205 final | 7,856 | Measured here: ≈1.6 M gas typical, ≤ 2.49 M worst-case execution per signature. A 5-signature proposal is ≤ 13.25 M, which fits the 16.78 M cap. | ~3 s in my Python signer; ~1.1 s noble on an M2 (your PQ-01 data) | Category 1. All hashes are SHA-256, so every one uses precompile 0x02. |
| SHA2-128f | FIPS 205 final | 17,088 | Worse on every EVM axis (d=22, h′=3, k=33), with roughly 3× the hash calls and 2.2× the calldata. | Faster signing | No reason to switch for this use. |
| SHA2-192s / 256s | FIPS 205 final | 16,224 / 29,792 | For categories 3 and 5, FIPS 205 §11.2.2 moves H_msg, H and T to SHA-512 and PRF_msg to HMAC-SHA-512. There is **no SHA-512 precompile**, so hundreds of tree hashes per signature would run as bytecode. *Estimate, not measured:* five signatures would far exceed one transaction under that assumption. | Slower | Higher security category, but not viable on-chain without a precompile or splitting across transactions. |
| SHAKE variants (any level) | FIPS 205 final | as above | The `KECCAK256` opcode uses Keccak padding 0x01, while SHAKE uses 0x1F, so the opcode cannot compute SHAKE. Keccak-f would have to run in bytecode. | — | Not viable on the EVM today. |
| **SLH-DSA-SHA2-128-24** | **SP 800-230 *initial public draft*** (Apr 13, 2026; comments closed) | 3,856 | Third-party measurement: about 142 K gas per verification. Uses SHA-256 only, so the precompile applies. If confirmed, approvals become cheap enough for routine 2-of-3 transfers. | Very high: h′=22 with d=1 means about 1.07 B hash calls for keygen or uncached signing, per the same source. That is problematic on hardware signers without caching, which the draft permits. | Hard limit of 2^24 signatures per key, which suits a wallet but must be enforced across restored backups. "Not approved for general-purpose use." Track it; migrate only after the final publication and a signer-feasibility study. |
| SPHINCS- (C12/C13, Keccak variants) | Non-standard research (ethresear.ch post, Jun 2026) | 3,704–6,512 | Author reports about 94–276 K gas. Keccak substitution and WOTS+C/FORS+C grinding break FIPS 205 compliance. | C13 grinding is about 4.3 M hash calls | Would need its own security analysis and audit. Good research input, but not a compliance-preserving swap. |
| leanSPHINCS / leanSig | Proposal / research (EF) | — | leanSPHINCS depends on a draft EIP and STARK aggregation. leanSig is **stateful XMSS** designed for consensus, not wallets. | — | Not deployable for this account. |

Assumptions:
- Category 1 security for a long-lived custody key matches NIST's lowest category. The 32-byte Keccak envelope gives about 128-bit classical collision resistance, consistent with that.
- Stronger categories are currently blocked by EVM primitives, not by cryptography. If that matters to you, the real lever is an SHA-512 or SLH-DSA precompile, not a different parameter set.

Sources: FIPS 205 (https://doi.org/10.6028/NIST.FIPS.205), Table 2 and §11.2.2; NIST SP 800-230 ipd (https://csrc.nist.gov/pubs/sp/800/230/ipd), Table 1; the ethresear.ch SPHINCS- post (https://ethresear.ch/t/sphincs-minus-efficient-stateless-post-quantum-signature-verification-on-the-evm/25165); ePrint 2025/1332 (leanSig); EIP-7825.

## 5. Tests: run, results and not run

| Test (this review) | Kind | Result |
|---|---|---|
| `tools/keccak.py` self-test | — | pass (empty and "abc" vectors; independently encoded digests later match the contract's `changeDigest`) |
| `t_slh_selftest.py` | REAL crypto, clean-room | NIST pure 14/14; internal 14/14; PQ-01 fixtures 6/6; own sign/verify; wrong context rejected |
| `t_evm_verifier.py` | REAL crypto, compiled bytecode | NIST pure 14/14 on VectorStudy; **gas matches recorded exactly** (3/3); fixtures 6/6 on Scratch |
| `t_diff_fuzz.py` | REAL crypto, differential | 154/154 agree; 0/150 mutations accepted; opcode audit clean |
| `t_control_real.py` | REAL crypto, compiled ControlStudy | vectors 3/3 (independent encoder); context and slot-swap rejection; 7,855- and 7,857-byte signatures rejected; full lifecycle; replay rejected |
| `t_control_findings.py` | **MOCK** signatures | R1–R5 reproduce F1–F4; R6 negative control |
| `t_gas_bound.py` | REAL crypto | linear gas model; worst-case proposal ≈13.25 M |
| `pq-01/authority_model.py` (yours) | abstract model | reproduces recorded output (59 groups, 6,627 transitions) |

Versions: Node v22.23.5; Python 3.13.18 (the cloud workspace; the VM has 3.10.12); solc 0.8.28+commit.7893614a.Emscripten.clang.

**Not run:**
- Your `pq-01/study.cjs`, `compare.cjs` (OpenSSL/noble interop), `pq-02/run.cjs` and `pq-03/run.cjs`: no runnable Hardhat engine or registry access (see §1);
- the noble-based child-process recovery rehearsal;
- the PQ-04 offline kit, which was not reviewed.

My EVM is not a conformance-tested client. Its exact gas agreement with your Hardhat receipts is strong but indirect evidence, and Codex should still run the Hardhat suite on the Mac.

## 6. Next software-only milestone: PQ-05 "transfer-capable lab account, end to end"

**Goal:** the smallest account that can hold and move lab ETH and one ERC-20 under the frozen control format, with an honest-signer path that does not trust the relay. It stays local-chain only.

**Prerequisites (decisions):**
1. resolve F1 (pick a lockdown/escape policy) and F2 (window cap plus `invalidateNonce`);
2. freeze a **transfer envelope v1** (lane 2, its own nonce, recipient/asset/amount, window), domain-separated from control;
3. decide whether transfers need 2-of-3, or 1-of-3 plus a delay, with the gas implications from §3.1;
4. choose the backup format and KDF for *human* passwords, for example Argon2id with stated parameters.

**Components and acceptance tests:**

| Component | Acceptance tests (all automated, local chain) |
|---|---|
| **Account core** (immutable, constructor checks per F3) | Deploy fails if verifier code is absent or its codehash ≠ the profile value. Transfers revert while `pendingId != 0`, except the F1 escape if chosen. Reentrancy: a malicious ERC-20 and a receiver contract cannot re-enter or double-spend. A failed transfer still consumes the transfer nonce, with that behaviour specified. |
| **Authenticated public metadata** | The account exposes `configurationHash()`, `epoch`, `nonce`, `pendingId` and `readyAt`. The signer verifies these via `eth_getProof` against a block header it trusts by explicit policy. A malicious RPC proxy that alters keys, nonce, epoch, pending ID or the profile **must** cause the signer to refuse (one test per field). |
| **Signer review interface** (CLI/TUI reference, not hardware) | It shows decoded chain, full account, action, old/new key fingerprints, window, nonce/epoch, delay and amount/recipient. It refuses windows above the cap, chain IDs outside the allowlist, digests it did not compute itself, and contexts that do not match the role. Golden-file tests compare display output against the vectors. |
| **Relay handling** | The relay simulates before sending and rejects bundles over a gas budget derived from §3.1. It never alters a field without invalidating signatures (tamper tests). Mempool-replacement and front-run tests show at most one acceptance, which is idempotent. A relay that withholds a bundle is handled by `invalidateNonce` (F2). |
| **Backup restoration** | Versioned format bound to chain, account, verifier profile, slot and public key. Restore reproduces the exact public key. Wrong password, a truncated or bit-flipped ciphertext, or a wrong account or slot all fail closed. Cross-implementation restore uses two independent decoders. |
| **Failure behaviour** | A scripted matrix: one key lost (recover via 2 keys); two keys lost (documented permanent loss, no false hope in the UI); key lost while pending; next-key lost before finalize (cancel path); relay down (self-submit path); quorum race (the F1 policy behaves as specified). |
| **Assurance** | A property-based multi-actor fuzzer with at least two independent quorum holders, liveness assertions, coverage reported per transition **including replace and `finalize:configuration`**, a CI opcode audit of the verifier, and the per-fork gas-bound test. |

**Exit criteria:** every test above passes on the Mac Hardhat suite and on this independent EVM harness, with matching gas within calldata-zero-byte differences. The findings F1–F3 must be closed or explicitly accepted in the spec. Physical-device and air-gap testing remain a separate later gate.

## 7. Handoff for Codex

**Added (new directory only):** `research/pq-review-claude/`
- `REVIEW.md` (this file) and `run_all.sh` (offline reproduction; needs Node and Python 3.10+, with no npm install);
- `tools/`: `compile_local.cjs` (pinned solc, same settings), `evm.py` (validated against your gas receipts), `keccak.py`, `abi.py`, `slh.py` (clean-room FIPS 205), `control.py` (independent schema encoder and driver);
- `tests/`: `t_slh_selftest.py`, `t_evm_verifier.py`, `t_diff_fuzz.py`, `t_control_real.py`, `t_control_findings.py` (MOCK), `t_gas_bound.py`;
- `out/*.log`: the logs from my run.

No existing file was modified. Nothing was committed or pushed.

**Unresolved decisions for you:** the F1 policy; the F2 window cap and invalidation; transfer quorum and delay; whether SP 800-230 128-24 is on the roadmap; the human-password KDF and backup format.

**Recommended next actions for Codex:**
1. On the Mac, run `research/pq-review-claude/run_all.sh` and the existing `pq-03/run.cjs`. Confirm that the gas numbers agree.
2. Port R1–R5 into the Hardhat suite as *expected-to-fail-until-fixed* tests.
3. Implement F3 (constructor check) and F2 (window cap plus `invalidateNonce`) in a **new** `pq-05/` harness, leaving PQ-03 intact. Regenerate vectors under a new schema version.
4. Add a two-quorum-holder actor and liveness checks to the randomized campaign. Fix the `finalize:configuration` coverage gap.
5. Add the opcode audit and the gas-bound test to CI.
6. Correct the wording in PQ-02 and PQ-03 RESULTS per §3.
7. Remove the Finder `* 2.*` duplicates from `pq-01/node_modules`, or reinstall with `npm ci`.
