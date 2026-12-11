# Phil PQ-05…PQ-15: adversarial review 02

Reviewer: Claude (Opus 5.5), December 8, 2026. This is an independent adversarial engineering review with executable reproductions. It is **not a professional audit**, and it does **not certify** the wallet as safe. It covers the combined PQ-05–PQ-15 prototype with `research/pq-15/server.cjs` as the entry point. Review 01 (PQ-01–PQ-03) is separate and does not approve later work.

Evidence labels: **[E]** executed by me in this review · **[S]** statically reviewed source · **[U]** unverified (not established by me).

## 0. Scope, versions and what was (not) run

| Item | Value |
|---|---|
| Repository HEAD | `3565a0c7ddbf9634c226bdb7044b00be3b1a33ec`. PQ-02 to PQ-15 are untracked and PQ-01 is staged, so the reviewed code exists only in the working tree. |
| Reviewed sources | 157 files (`ROADMAP.md`, `pq-05` to `pq-15`, excluding `node_modules`). Their hashes are in `reviewed-sources.sha256`; that manifest's own SHA-256 is `a0095cfe…62a1461`. |
| Key file hashes (prefix) | `pq-15/server.cjs d6ecc224…` · `pq-13/workflow.cjs 492932db…` · `pq-13/storage.cjs b21afe93…` · `pq-14/recovery.cjs 8d384366…` · `pq-11/journal.cjs 9b7a8547…` · `pq-09/signer.cjs c6a3771c…` · `pq-09/review.cjs 79d28051…` · `pq-06/TransferStudy.sol 38a3744e…` · `pq-06/ControlV6Study.sol 27353816…` · `pq-09/TransferRevokeStudy.sol 50a17c16…` · `pq-05/SLH128sV5Study.sol f51bc09f…` |
| Packet zip | **Not reviewed.** `outputs/Phil-PQ15-Research-Packet.zip` sits outside the connected folder, and the access request timed out. Its SHA-256 manifest was **not** compared against the repository [U]. |
| Environment | Linux aarch64 VM on your Mac with Node v22.23.5, plus a cloud workspace with Python 3.13 and the pinned solc 0.8.28 (soljson). The npm registry returned HTTP 403 in both. Your `node_modules` contains only the **darwin-arm64** Hardhat EDR engine, so no substitute tooling was installed. |
| Your runners, executed [E] | `pq-15/http-tests.cjs` reproduced the old crash and the fix. `pq-13/storage-tests.cjs` passed 9/9 and `pq-14/guard-tests.cjs` passed 6/6. All were run in an isolated copy, and their result JSONs are **byte-identical** to your recorded files. |
| Your runners, **not** run | `pq-15/integration.cjs` and every Hardhat/EDR-based runner, including the pq-01 crypto runners. Statements about those paths are [S] or rest on your recorded results [U]. |
| Isolation | Every run used a copy under the VM home with `node_modules` symlinked read-only, plus disposable `os.tmpdir()` fixtures that were deleted afterwards. I read no user session directories, passwords, keys or environment variables. Nothing in the repository was modified except this new directory. |

## 1. Findings (severity-ranked)

Severity is assessed for the *design being validated* (a durable, recoverable 2-of-3 wallet), not for a disposable lab. Several items are availability defects with no in-tool recovery, and I rate those up because "durable recovery" is a stated release gate.

### F02-01 HIGH: The coordinator vault silently becomes unreadable after about 31 submitted operations, and it holds the only copy of both signer passwords [E]

- **Where:** `pq-13/storage.cjs` L2 (`atomic` writes any size) and L3 (`read` refuses files over 4 MiB). In `pq-13/workflow.cjs`, L56 (`save` persists every operation with its signatures, calldata and display), L64 (device passwords live only in `secrets`), L68 (`unlock` → `D.read`) and L81 (`save` runs after *every* action). The recovery tool's `pq-14/recovery.cjs` L6 applies the same 4 MiB cap.
- **Prerequisites:** ordinary use. Operations are never pruned. Each submitted transfer stores two 7,856-byte signatures plus about 16.5 KB of calldata as hex inside JSON, which is then encrypted and hex-encoded again.
- **Reproduction:** `tests/capacity.cjs` uses the project's own `seal`/`atomic`/`read` with synthetic operations matching the saved schema. Vaults with 31 operations read back. The 32nd saves without error (4,282,122 bytes), then `read` fails with `file type/size`.
- **Impact:** the next `unlock` (after a restart or `lock`) fails with the generic "Unlock failed…" message, and `recover.cjs` reports `VAULT_UNREADABLE`. The signer state files remain, but their random 32-byte passwords exist only inside that vault. No provided tool can reach the keys again without code changes. Funds are not lost on-chain, but the wallet loses all signing ability. The exact count may vary by one or two with real display/calldata sizes [S].
- **Minimal fix:**
  - enforce the read cap at **write** time and refuse to save (fail before broadcast) rather than write an unreadable file;
  - compact terminal operations, keeping only the id, state, digest, hash and journal reference, never signatures or calldata after confirmation;
  - keep device-unlock material in a separately recoverable record;
  - add a regression test that drives 100 or more operations through `lock`/`unlock`.

### F02-02 HIGH: Each signer has a hard lifetime of about 64 signatures, with no compaction [E]

- **Where:** `pq-09/signer.cjs` L51 (`store` refuses sealed state over 2 MiB), L72 and L77 (every transfer or revocation adds an intent that caches the full response, including the 7,856-byte signature). `REVOCATION-SPEC.md` acknowledges "safe compaction/recovery … unresolved".
- **Reproduction:** `tests/capacity.cjs` uses the signer's exact plaintext layout. Each intent adds about 32,270 sealed bytes, so the store fills after 64 intents.
- **Impact:** after roughly 64 signatures per key (fewer when abandoned transfers force revocations; see F02-11), `signOperation` throws at L72 *before* signing. This fails closed, but the key becomes permanently unusable for spending through this signer, and recovery only comes from a key change made with the *other* signers while they still have capacity.
- **Minimal fix:** prune intents for nonces below the **proven** on-chain `spendNonce` (the reviewer already proves it). Drop cached responses once their nonce is consumed, and keep a monotonic floor `{epoch, spendNonce}` in place of the discarded history. Add a 500-signature soak test.

### F02-03 HIGH (design): One bearer token plus one unlock equals full 2-of-3 authority; "human approval" is machine-computable; the checkpoint "trust anchor" is the coordinator itself [E for the routing, S for the composition]

- **Where:**
  - `pq-15/server.cjs` L11, L43–44: `token` is written to `connection.json` (mode 0600).
  - `server.cjs` L29: the `approval` string comes from the HTTP client.
  - `pq-09/review.cjs` L100: the only check is `typed === 'APPROVE ' + digest`, and the digest is returned by `review`.
  - `pq-13/workflow.cjs` L59–64: one vault holds the **publisher secret key**, the relay key and **both** signer passwords.
  - `workflow.cjs` L50: the coordinator signs the checkpoints that `signer.cjs` L22 then "independently" verifies.
  - `review.cjs` L79: the display says "Proofs checked against a separately trusted checkpoint".
- **Reproduction:** `tests/http-adversarial.cjs` H3, with the workflow stubbed. A single token drives unlock → prepare → sign slot 0 → sign slot 2 → submit, using approvals computed from the digest; the stub received `APPROVE 0xab…` twice.
- **Impact:** while unlocked (there is no idle relock), any same-user process that can read `connection.json` holds both keys' authority. Checkpoint signatures add **no** protection against a compromised coordinator or RPC, because the coordinator signs whatever it captured from that RPC. Your gate "a single coordinator unlock controls both same-host test signers" covers part of this. The co-resident publisher key, the computable approvals and the misleading display wording are not stated there.
- **Disagreement:** calling this path "proof review" or "human review" overstates it. In this composition it is a consistency check run by the party it is meant to check.
- **Minimal fix (lab-honest):**
  - change the display text to "checkpoint signed by this coordinator";
  - add an idle relock;
  - collect signer approval in the signer process over a separate channel (TTY or OS prompt), never as an HTTP field;
  - move the publisher key out of the coordinator vault before claiming checkpoint independence.

### F02-04 MEDIUM: Lock files are created before their owner is recorded, and the journal writer lock never records an owner, so a crash leaves locks recovery permanently refuses to clear [E]

- **Where:**
  - `pq-11/journal.cjs` L21 (`.lock` is opened `wx` and never written);
  - `pq-09/signer.cjs` L53 (open, then write the PID);
  - `pq-11/journal.cjs` L73 (action lock: open, then write);
  - `pq-14/recovery.cjs` L5 and L60 (guard and service lock: open, then write);
  - `recovery.cjs` L9 (an empty or unparseable lock is classed as `unknown`), and L45 and L47 (any `unknown` lock blocks quarantine).
- **Reproduction:** `tests/crash-locks.cjs` simulates process death (`process.exit` injected inside the real functions).

  | Case | Result |
  |---|---|
  | C1 | Death inside `J.write` leaves a 0-byte `journal/1.json.lock`. Every later write fails with `EEXIST`, and recovery reports `LOCK_OWNER_NOT_STOPPED`. |
  | C2 | Same pattern for the signer lock. |
  | C3 | Death inside `acquireService` strands **both** an empty `service.lock` and `recovery.guard`. After that, `inspect` and service start both fail with `EEXIST`. |

- **Impact:** permanent loss of progress through the provided tools. This preserves safety and does not change signed state, but your own integration check "unidentifiable empty writer lock blocks clearance" is exactly the state a crash produces, and no path forward exists.
- **Minimal fix:**
  - write the owner record `{pid, process start time, boot id, hostname, purpose}` to a temp file, then `link()` it to the lock name, so a lock never exists without an owner;
  - give the journal `.lock` an owner;
  - add an evidence-preserving, explicitly confirmed path for empty locks once the service is confirmed stopped and no guard is held;
  - make `recovery.guard` self-describing and clearable by the same confirmation flow.

### F02-05 MEDIUM: Recovery trusts host-local PIDs, so a live owner on another host or namespace is treated as stopped [E] (+ environment indicators [U])

- **Where:** `pq-14/recovery.cjs` L8 (`kill(pid,0)`; `ESRCH` means stopped) and L55–56 (moves the lock).
- **Reproduction:** `crash-locks.cjs` C4 writes a signer lock owned by a PID that does not exist on this host; `inspect` marks it `stopped` and `quarantine` moves it.
- **Prerequisite:** a session directory shared across hosts, VMs or containers (network or cloud-synced folders, or a container with its own PID namespace).
  - *Indicator [U]:* your checkout is under `~/Documents`, and in review 01 I hit Finder-style `* 2.*` duplicates and `EDEADLK` ("Resource deadlock avoided") reads under `pq-01/node_modules`. Those patterns are consistent with a cloud-synced Documents folder, but I did not confirm that.
- **Impact:** two coordinators writing the same signer state can lose an intent update (both load revision N and each writes N+1). That defeats the equivocation guard, so recovery becomes a path to **silent authority weakening**, which your brief asked me to look for. Plain PID reuse fails safe ("active").
- **Minimal fix:**
  - include boot id, hostname and process start time in every lock, and refuse to clear locks from a foreign host or boot;
  - refuse session directories on network or synced filesystems, or document the restriction prominently;
  - prefer OS advisory locks (`flock`) held for the process lifetime.

### F02-06 MEDIUM: A `reorged` submission is a dead end that blocks all later submissions, revocations included [E for the journal layer, S for the workflow]

- **Where:** `pq-11/journal.cjs` L36 and L39 (a missing or moved receipt after observation becomes `reorged`) and L61 (rebroadcast requires `submission_unknown`). `pq-13/workflow.cjs` L117 makes `submit` refuse while any operation is `reorged`.
- **Reproduction:** `crash-locks.cjs` C5, using a stub RPC. The first reconcile returns `confirmed_local`; once the receipt disappears it returns `reorged`; exact-bytes rebroadcast is then refused.
- **Impact:** a reorg that drops the transaction (or a lab `evm_revert`, which `pq-13/chain.cjs` L5 permits) stops all further spending *and* spending revocation. No code path resolves it. This is safe but permanently stuck.
- **Minimal fix:** define the resolution explicitly.
  - If the relay nonce is still unconsumed at a safe depth, allow the same exact-bytes rebroadcast flow, with confirmation.
  - If the nonce was consumed by another transaction, mark the operation `abandoned_after_reorg` after re-proving the account's `spendNonce`.
  - Retest both cases on a real reorg (`evm_snapshot`/`evm_revert`) in Hardhat.

### F02-07 MEDIUM (design): The immutable 3,000,000-gas verifier budget is the only asset path, and the worst-case estimate leaves about 14% headroom [E estimate, S design]

- **Where:** `pq-06/TransferStudy.sol` L35 and `pq-09/TransferRevokeStudy.sol` L24 (`staticcall(3000000, …)`), with no other asset-moving path. `ControlV6Study.sol` L49 uses an uncapped call, but control moves no assets.
- **Measurement:** `tests/v5-gas.py` runs the masked PQ-05 verifier on review 01's independent EVM, which previously matched three of your Hardhat receipts exactly. Ten real signatures were measured. The fit is 471,279 + 587.8 gas per chain step, with a maximum residual of 290. Extrapolated to the 510-steps-per-layer maximum, that gives **≈2.57 M**, leaving about 0.43 M of headroom.
  - You correctly noted in PQ-05 that this is an **estimate**, not a compiled-path proof. I agree, and I withdraw any wording in review 01 that implied a proven bound.
- **Impact:** honest signatures sit near 1.6 M, so there is no current risk. A future fork that reprices SHA-256, memory or call costs could push valid signatures over the fixed budget. Every transfer *and* revocation would then fail, permanently, for the immutable account. Your specs already note the budget is unproven; the new point is that no escape exists.
- **Minimal fix:** don't hard-code a tight constant. Either forward all available gas, since the 63/64 rule already bounds it, or set a much larger cap. Pair that with a tested migration path.

### F02-08 LOW: Paired rollback of signer state and witness passes offline checks [E] (acknowledged gate)

- **Where:** the witness sits beside the state and has the same writer (`pq-13/workflow.cjs` L54; `signer.cjs` L51).
- **Reproduction:** `crash-locks.cjs` C7 moves the signer from revision 0 to 1 with an authentic newer checkpoint, then restores the old pair. The signer loads revision 0 and recovery reports no issues.
- **Nuance [S]:** the reviewer requires `request.nonce == proven spendNonce` (`review.cjs` L70). Rollback therefore only reopens equivocation at the **current, not yet consumed** nonce. The impact is a conflicting second transfer racing an earlier signed one, not replay of old nonces.

### F02-09 LOW: Relay fee exposure to the RPC [S]

`workflow.cjs` L124 takes `gasPrice` from the trusted RPC and sets `gasLimit = 16,777,216` with no ceiling. A misbehaving RPC can make one submission consume the relay's whole balance (1 ETH in the lab). Add a fee ceiling in the signed or operator policy.

### F02-10 LOW: KDF strength for the vault that holds all authority [S]

`storage.cjs` L6 and L10 and `signer.cjs` L7 use scrypt N=2^15, r=8. Combined with F02-03, an offline copy of `vault.json` is one password away from both keys. Use N ≥ 2^17 (or Argon2id with stated parameters) and a password-policy gate. You already list password/backup policy as open.

### F02-11 LOW (design note): An abandoned or expired transfer costs an on-chain revocation and consumes signer capacity [S]

This is intended (`REVOCATION-SPEC.md` L52–56): a changed transfer stays blocked at the same nonce. With a 600-second window (`workflow.cjs` L42), any operation left half-signed must be revoked on-chain (two verifications, about 3.4 M gas), and each revocation also uses F02-02 capacity. Document this cost in the UX.

### Verified sound (no defect found)

**F15-01 fix [E].**
- `server.cjs` L16–17 compares byte lengths before `timingSafeEqual`. `http-adversarial.cjs` H1 sent 200 random Latin-1 credentials plus structural variants and never crashed the service.
  - 144 requests got 400 from Node's own header parser and 56 got 403.
  - Trailing whitespace is stripped per RFC 9110, so `token + space` is accepted as the token (expected).
  - With duplicate `Authorization` headers, Node keeps the first.
- H2 checked malformed bodies with a valid token: invalid JSON, `null`, arrays, `__proto__`, invalid UTF-8, 16 KiB+1 and 32 KiB chunked bodies, a client reset mid-request, a wrong session, unknown and test-only actions, and a bad slot. All were rejected, the service stayed up and nothing was unhandled.
- H4 confirmed a clean stop releases the lock.

**Intent binding [S].**
- The digest binds chain id, account, configuration (profile and keys), epoch, lane, nonce, window, action and payload (asset, token codehash, recipient, amount, fee recipient, fee, gas budgets).
- The signer recomputes the digest from proof-verified state rather than trusting the coordinator (`signer.cjs` L66; `review.cjs` L47–78).
- The coordinator re-verifies every stored signature at unlock (`workflow.cjs` L73).
- The journal checks the raw transaction against chain, relay, destination, value, gas and calldata-decoded request (`journal.cjs` L6–15).
- Reconcile requires the exact `TransferResult`/`SpendRevoked` event and digest (L44–51).

**Transfer semantics [S].**
- The relay gas-griefing reserve and inner budget arithmetic hold for `assetGas ≤ 500k`.
- The self-call rolls back token side effects; fee failure reverts everything, nonce included; asset failure consumes the nonce and pays no fee.
- `nonReentrant` is on every state-changing entry point, and transfers are frozen while a change is pending.
- Review 01's F2 and F3 are resolved in `ControlV6Study.sol` (window cap L45, `invalidateNonce` L65, constructor checks L24–25).

**Other [E/S].**
- Old-but-authentic vault with a surviving journal: detected, fails closed (C6).
- Plan binding and typed confirmation in quarantine [S].

## 2. Threat-model statement: cooperative vs hostile local user

Every file protection here (0600 modes, symlink refusal, `lstat` checks, guards, PID locks) is a **cooperation protocol** between well-behaved processes of the same user. A **hostile process running as the same user** can do all of the following [S]:
- read `connection.json` and act with the token (F02-03);
- key-log or replace the code these entry points load at runtime from the writable repository;
- copy `vault.json` for offline guessing;
- roll back files as a matched pair (F02-08).

None of the checks defend against that, and the `lstat`→`readFileSync` time-of-check gaps (`storage.cjs` L3; `recovery.cjs` L6) only matter in that already-lost case. Write this assumption explicitly into the PQ-15 gates. Separate OS users, or separate devices, are the minimum for any independence claim.

## 3. Two-of-three, freeze and liveness

- **Unchanged by design [S].** Two compromised keys hold authority, and competing quorums can sustain a freeze. I accept your PQ-05 correction to review 01: my R2 "frozen throughout" overstated it, because each cancel transaction briefly clears the freeze. Your replacement-only test is the right continuous-freeze evidence.
- **New interaction [S]:** with F02-03, the HTTP token is effectively a two-key credential on this host, so "one compromised device" in this prototype already means quorum.
- **No silent weakening through fallback [S].** The verifier is immutable, recovery never signs or broadcasts, and quarantine only moves locks. The exception is F02-05: clearing the locks of a live foreign writer can lose signer intents.

## 4. Roadmap (leanPCS / EIP-8288)

Source-checked on 2026-12-08:
- **EIP-8288** is a *Draft* titled "In-mempool signature and proof aggregation" (Buterin and Coratger, created 2026-06-03). It **requires EIP-2718 and EIP-8141**. It defines a dependency frame mode and recursive-STARK aggregation and names only `LEANSPHINCS_SCHEME` and `LEANSTARK_SCHEME`. It does not mention leanPCS. It needs a network upgrade, names no fork, and defines no private-transfer mechanism. https://eips.ethereum.org/EIPS/eip-8288
- **leanVM** README: "not (yet) production ready", with formal verification "in progress". https://github.com/leanEthereum/leanVM
- Secondary coverage of Buterin's Nov 16, 2026 posts (Decrypt) describes leanPCS as one of three paths that "could potentially be implemented very quickly". It gives **no target date** and does not mention BN254 or formal verification. https://decrypt.co/383294
- The roadmap's "June target" and BN254/formal-verification attributions are therefore **[U]**: I could not access the original post.

Assessment:
- The roadmap's protocol statements match these sources, and it keeps signature security (SLH-DSA, leanSPHINCS) distinct from leanPCS (a polynomial-commitment building block).
- Two additions:
  - (a) Adopting EIP-8288 aggregation would move signature verification **out of Phil's immutable verifier into block validity**, so the account's security would then rest on recursive-STARK soundness and client consensus, per the EIP's own security section. That calls for a new account version and new keys, because leanSPHINCS is not FIPS 205 SHA2-128s. Step 6 should state this.
  - (b) There is not yet a pinned leanPCS specification to map Phil's binding into, so step 3 cannot produce compatibility evidence until one exists.
- **Disagreement on ordering:** F02-01 and F02-02 show the persistence layer has hard lifetime cliffs. Bounded storage and compaction should come before new protocol work.

## 5. Tests in this directory

| File | Kind | Result |
|---|---|---|
| `tests/crash-locks.cjs` | [E] real project modules, real noble SLH-DSA signer states, sealed vault and relay-signed journal; stub RPC; no chain | C0–C7 all pass (they reproduce F02-04, -05, -06 and -08, plus the C6 safe stop) |
| `tests/http-adversarial.cjs` | [E] real `pq-15/server.cjs` routing, **stubbed workflow**; no cryptographic claim | H1–H4 pass |
| `tests/capacity.cjs` | [E] the project's storage module plus the signer's exact sealing layout | vault: 31 readable / 32 bricks; signer: 64 intents |
| `tests/v5-gas.py` | [E] estimate; uses `../pq-review-claude/tools` (review 01's EVM and SLH implementations) | worst case ≈ 2.57 M against a 3.0 M budget |

Results are in `results/`. `results/upstream-runners/` holds your three runners' outputs from my run, byte-identical to your recorded files.

Run them as follows, with the research directory (containing `pq-01`…`pq-15`) as the argument:
- `node tests/crash-locks.cjs <research>`
- `node tests/http-adversarial.cjs <research>`
- `node tests/capacity.cjs <research>`
- `python3 -I tests/v5-gas.py <build.json> <pq-01/results/public-fixtures.json>`. Build the JSON with review 01's `tools/compile_local.cjs`, including `SLH128sV5Study.sol`.

## 6. Remaining blockers (not fixed by anything here)

- Independent devices or OS users for signers.
- A publisher separated from the coordinator.
- A monotonic anchor against paired rollback.
- Real power-loss testing.
- Finality and reorg policy.
- A compiled-path gas bound and a fork-repricing plan.
- Password and backup policy.
- `integration.cjs` re-run on macOS after the fixes.
- Packet manifest comparison.
- A professional cryptographic and contract audit.

## 7. Handoff for Codex (fixes that require retesting)

1. **F02-01 vault capacity.**
   - Enforce the read cap at save time and compact terminal operations.
   - Retest: 100+ operations with `lock`/`unlock` and restart, then re-run `integration.cjs` and `capacity.cjs`, expecting no unreadable state.
2. **F02-02 signer compaction.**
   - Prune below the proven `spendNonce` and keep a monotonic floor.
   - Retest: a 500-signature soak, plus a check that equivocation is still refused at the current nonce after pruning.
3. **F02-04 owner-first locks.**
   - Use temp file plus `link()`, give the journal lock an owner, and add a confirmed path for empty, guard and service-start locks.
   - Retest: `crash-locks.cjs` C1–C3 should flip from "blocked" to "recoverable with confirmation", and guard tests should stay green.
4. **F02-05 host and boot identity in locks, plus a check against synced filesystems.**
   - Retest: C4 should refuse.
5. **F02-06 reorg resolution path.**
   - Retest in Hardhat with `evm_snapshot`/`evm_revert`, both with the relay nonce unconsumed and consumed. Confirm revocations remain possible.
6. **F02-03 honesty and interface fixes.**
   - Change the display wording, add an idle relock, and move signer approval out of HTTP.
   - Retest: `http-adversarial.cjs` H3 should fail to obtain the second signature through HTTP alone.
7. **F02-07 gas budget.** Remove or widen the constant in a *new* contract version, then re-run the PQ-06 and PQ-09 gas and adversarial suites.
8. **F02-09 and F02-10.** Add a fee ceiling and stronger KDF parameters, then re-run `storage-tests.cjs` and the integration suite.

Re-run `node research/pq-15/http-tests.cjs`, `integration.cjs`, `pq-13/storage-tests.cjs` and `pq-14/guard-tests.cjs` on the Mac after every item.
