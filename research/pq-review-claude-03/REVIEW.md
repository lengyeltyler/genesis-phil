# Claude review 03: PQ-16 persistence and F02-04/F02-05 disposition

Reviewer: Claude (Opus 5.5), December 10, 2026. This is an independent engineering review, **not a professional audit** and not a safety or production-readiness certification. Evidence labels: **[E]** executed by me · **[S]** statically reviewed · **[C]** Codex-recorded result I did not reproduce · **[U]** unverified.

## 0. Scope and versions

| Item | Value |
|---|---|
| Repository HEAD | `3565a0c7…` (unchanged). PQ-02 to PQ-16 remain untracked working-tree files. |
| Read first | `ROADMAP.md`, `pq-review-claude-02/REVIEW.md`, `review02-intake/RESPONSE.md`, `pq-16/README.md`, `RESULTS.md` and `REVIEW-RESPONSE.md`. The `outputs/Phil-PQ16-Results.md` and `Phil-PQ16-Review-Response.md` files are byte-identical to the `pq-16` copies [E]. No `AGENTS.md` exists in the workspace [E]. |
| Source read | All of `pq-16/*.cjs` except the soak and test bodies. Followed imports: `pq-11/journal.cjs`, `pq-13/rpc.cjs`, `pq-13/secret.cjs`, `pq-09/encoding.cjs`. Diffs taken against `pq-09/signer.cjs`, `pq-13/workflow.cjs`, `pq-14/recovery.cjs` and `pq-15/server.cjs`. |
| Hash manifest | `p16-reviewed.sha256` (32 files, SHA-256 `f6c645c3…1e987b`), plus `pre-existing.sha256` covering the 325 pre-existing research files. Key prefixes: `pq-16/recovery.cjs 248388bf`, `records.cjs 808f2549`, `storage.cjs 1c9eaf78`, `signer.cjs 381d9097`, `workflow.cjs b040aab4`, `server.cjs 1744bc24`, `pq-11/journal.cjs 9b7a8547`. |
| Environment | Linux aarch64 VM on your Mac, Node v22.23.5. The npm registry returned 403, and only the darwin-arm64 Hardhat engine is installed, so no Hardhat-based runner could execute. I installed nothing. |

## 1. Independent PQ-16 assessment

### What I verified

- **Symmetric size bounds [E][S].** `pq-16/storage.cjs` L3 refuses any write above `MAX_BYTES` before creating a temp file, matching the read cap at L4. `records.cjs` L15 pre-checks every dirty record against 256 KiB before replacing any of them. Re-run `capacity-tests.cjs`: **8/8 [E]**.
- **Separate unlock material [S][E].** `keys.json` is sealed once, in the session-creation branch of `workflow.cjs`, and operation saves go only through `records.save` (L56). The capacity test "operation updates never rewrite key-unlock material" passes [E].
- **Authenticated index [S].** `records.cjs` L12 fails closed on a missing indexed record or a sequence gap, and adopts an authenticated orphan record written before the index update. This is sound for crash ordering. It does not detect a coherent rollback of the record set together with the index (acknowledged).
- **Signer floor [S].** The `signOperation` in `pq-16/signer.cjs` advances `{epoch, nonce}` only after full proof review and typed confirmation. It refuses below-floor proofs. The current-nonce transfer conflict check and the revocation latch both run *before* any cached response is returned. Revocation renewal keeps one latch. I found no defect by reading.
- **Legacy rejection [E].** `compatibility-tests.cjs` 2/2, and HTTP regression passes [E].
- **Not reproduced by me [C]:** the 105-transfer coordinator soak, the 500-signature signer soak, the 9 floor checks and the 29 integration checks. All need Hardhat.

### Findings on PQ-16

| ID | Severity | Finding |
|---|---|---|
| P16-01 | Medium [E] | `pq-16/recovery.cjs` L34 asserts at most 1,000 journal entries, outside any `try`, while `records.cjs` L3 allows 10,000 operations. Executed: with 1,001 journal files, PQ-16 `inspect` **throws** "too many journal entries", so offline recovery becomes unavailable past roughly 1,000 submissions. **Fixed in PQ-17** (bound `4×MAX_OPERATIONS+64`); PQ-17 returns a plan on the same fixture [E]. |
| P16-02 | Low [S] | Every unlock re-reconciles *every* journal and rewrites each one (`workflow.cjs` L74 → `J.reconcile` → `write`). The cost is O(n) RPC calls plus n fsync'd writes, each with two lock lifecycles, so lock exposure grows with history. **Not changed in PQ-17.** Recommendation: reconcile only non-terminal journals at unlock. |
| P16-03 | Evidence ordering [E] | `results/integration.json` (Dec 8 23:47), `floors.json` (23:44) and the HTTP results (23:46) are older than the final `workflow.cjs`/`records.cjs` (23:49) and `review.cjs` (23:46). The soaks (23:55/23:58) and capacity results (Dec 10) postdate all sources. I re-ran HTTP, capacity and compatibility; integration and floors should be re-run on the Mac before their numbers are cited as current. |
| P16-04 | Info [S] | PQ-16 lock code is byte-identical to PQ-14: the hashes of `guarded`, `processState`, `lockInfo` and `acquireService` match, and `signer.locked()` is unchanged [E]. F02-04 and F02-05 were therefore fully open, as PQ-16 states. |

### Disposition of PQ-16's own claims

- **F02-01: endorse closure for the PQ-16 format.** The basis is the executed bound tests plus static review, with soak sizes on Codex evidence only. This does not cover legacy oversized vaults, and the collection is still finite (10,000 operations).
- **F02-02: the mechanism is correct by my reading.** The behavioural evidence (soak and floor) is Codex-only until re-run. Floor and paired-rollback limits are as PQ-16 states.

## 2. F02-04 and F02-05 disposition

| Finding | Status after PQ-17 | Basis |
|---|---|---|
| **F02-04** incomplete lock creation | **Resolved on Linux; pending on macOS.** All five lock types (service, guard, signer, journal writer, journal action) publish owner-complete records atomically. Review 02's stuck cases C1–C3 now become *recoverable with exact confirmation*. | `lock-tests.cjs` 18/18 [E]; `recovery-tests.cjs` R1–R3 and R7 [E]; macOS adapter unexecuted [U] |
| **F02-05** host-local PID trust | **Resolved within the declared model.** Owners carry host, boot, PID-namespace, PID and start-time identity. Foreign, legacy and unverifiable owners are refused, and non-local filesystems are refused at acquisition (your fuse-mounted checkout was refused, observed). | L0b, L7–L11 and R4–R6 [E + simulated records] |
| Residual risks | Hostile same-user forgery is out of scope. Cloned VMs with an identical machine id and boot id are indistinguishable. macOS sync detection is a path rule. Legacy locks have no automated path, by design. | [S] |

## 3. Roadmap source check

| Source | Codex summary | My reading |
|---|---|---|
| PQ-orbit (ethereum-magicians #30718) | Accurate | Posted December 10, 2026 by Caspar with Francesco and Barnabé (Ethlabs). It covers **validator consensus signatures only** (leanXMSS, no leanVM dependency, a stake-weighted core plus a sampled orbit, a capped number of attesters per epoch) and targets Q1 2027. It does not mention wallet or user transaction signatures or EIP-8288. Repliers dispute the security math (including inconsistent revert-cost figures between the main text and appendix) and ask for a narrower censorship-resistance claim. |
| Address collision resistance (ethresear.ch #11356) | Accurate | Vitalik, November 26, 2021, hypothetical address-space compression. **Not-yet-created multi-user wallets** are the unsafe case; mitigations are to deploy before funding, use an unpredictable salt, or use MPC. It makes no quantum claims, and its figures are classical (about 2^80 for collisions *today*). |

**I agree** with Codex's assessment. Neither source justifies replacing SLH-DSA or postponing persistence and recovery work. Two nuances:
1. "Deploy and verify before funding" is a **present-day** requirement for a multi-key account like Phil, not only a hypothetical, because the post puts current collision cost at about 2^80.
2. Phil's transfer security also depends on Ethereum consensus and finality, which PQ-orbit addresses separately. Track it as a dependency, not as part of wallet authorization.

I make no broader research claim from these two pages.

## 4. Remaining blockers

- Run PQ-17's lock and recovery suites on macOS (the darwin adapter is unexecuted).
- Re-run `pq-17/integration.cjs` and the PQ-16 integration, floor and soak suites on the Mac.
- Decide on a legacy-lock procedure.
- P16-02 unlock scalability.
- Still open from review 02: F02-03 (same-host authority, checkpoints), F02-06 (reorg), F02-07 (gas), F02-08 (paired rollback), F02-09 (fees), F02-10 (KDF/backup).
- Power-loss durability and physical isolation cannot be established by any software-only run.
- An independent professional audit.

See `HANDOFF.md` for the Codex handoff.
