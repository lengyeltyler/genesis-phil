# Claude review 28 — relay history and local-node reconciliation

This is a review only. No code under review was modified. No public RPC, real keys, wallet signing, deployment or execution bridge was used. **I did not run any EDR traffic.** Native Linux EDR could not be installed, and the Mac's dependencies were deliberately not used (§2). Nothing was committed or pushed. Adoption, execution and physical gates stay open.

## 1. Revisions and integrity

| Item | Value | Source |
|---|---|---|
| Remote `research/pq18-recovery-progress` | `9dc84bfb2f350af067a8af37b748786aa9229d58` | `git ls-remote` |
| Fresh disposable clone HEAD | `9dc84bfb2f350af067a8af37b748786aa9229d58` (parent `bb52387`) | clone `git rev-parse` |
| Mac checkout (stale, review location only) | `68533dbf2efd3bf673f5295b2baa211dcf9a4a18`; no tracked modifications | `git status --porcelain` |

| Check | Result |
|---|---|
| `pq-18/results/current-revision-review.sha256` | 112/112 OK |
| `results/source-sha256.json` | 56/56 OK |
| 30 baseline pins | 30/30 OK |
| All 176 review-27 hashes vs `bb52387` tree | 176/176 OK |
| Same list vs `9dc84bf` | 166 unchanged. 10 changed: ROADMAP-STATUS, ROADMAP, TESTNET-MVP, CLAUDE-NEXT-REVIEW, README and five result files. All are expected |
| Nine committed review-27 files vs the hashes I recorded | 9/9 identical |
| Untracked originals of reviews 22–27 in the Mac checkout | 57/57 identical |
| Import isolation | No runtime imports outside `research/`. `relay-ledger` and `relay-reconcile` are imported only by `relay-tests` and each other |
| Collector, decision, assembler, frozen reader | Unchanged since `bb52387`. The only code changes are four new relay/EDR files and the workflow |
| Runnable `.cjs` in the Linux copy | 177/177; aggregate `9aa6a97c6f5b83ab7b5216918f9667ccaf08b0e6845072f545f2fae75b8a2e71` |

`pq18-reviewed.sha256` here has 194 entries, with paths relative to `research/pq-18`. It contains the review-27 list recomputed at `9dc84bf`, plus REVIEW27-RESPONSE, RELAY-LEDGER, the four new sources, two new result files, `.github/workflows/pq18-edr.yml` and the nine review-27 files. File sha256: `d27dc432703aaea259f982795576a9bf461275a7a8a64f7c9e293d4c7471bf74`.

## 2. Native EDR: unavailable, reported separately

| Route | Outcome |
|---|---|
| `npm ci --prefix research/pq-01 --include=optional …` on the Linux VM (arm64) | The npm registry returned 403 for every tarball. npm created empty package directories, including `@nomicfoundation/edr-linux-arm64-gnu`, containing **0 files** (`claude28-edr-unavailable.txt`) |
| Cloud copy (x64) | Bash network access is off for this account; the registry is unreachable |
| Mac `node_modules` | Contains only `edr-darwin-arm64`. **Not used**, as instructed. An attempt to link its pure-JS packages for non-EDR work was blocked, and I did not route around that |
| `.github/workflows/pq18-edr.yml` (ubuntu-24.04, x64) | Its design is sound: `persist-credentials: false`, it asserts `edr-linux-x64-gnu` 0.26.0, and it runs `edr-compare --check` against the committed darwin digest. But **no CI result is committed**, and the Actions API needs credentials this session lacks. Linux EDR evidence is therefore unverified, not absent-by-failure |

Consequences:
- The chain pin, read-only boundary, driver setup and three-process comparison are **not reproduced** on Linux.
- What I could check: the committed Mac `relay-tests.json` (41) and `local-node-tests.json` (29) recompute to the committed normalized digest `e8fda9c4…5580`. That shows consistency, not reproduction.
- Committed traces contain no addresses, 32-byte hashes or raw transactions.

## 3. Suite reruns (non-root Linux, no dependencies)

| Suite | PASS |
|---|---|
| exact-bytes | 26 (fresh set) |
| authority 13, plan 54, plan-crash 27 | 94 (prior set) |
| 15 others, including local-node and relay | 0. Each stops at `require('ethers')` before its first check |
| **Total actually run** | **120** |

The Mac recorded 446 fresh + 284 prior = 730.

Reported separately:
- **Fabricated ready flow:** none of the 14 cases ran here.
- **Synthetic intents and mock responses:** none ran.
- **EDR:** none ran.
- **Timing metadata:** none was produced.
- **My probe** (`claude28-relay-probe.cjs`, sha256 `5ab7f586…43c6`) covers rollback, a forged header, sticky locks, untested signed fields, the abort path and 300 fuzz cases. It is syntax-checked but **not executed**, because it needs `ethers`. Its cases are a ready test plan, and the findings below rest on code reading.

## 4. Writer, records and restart (code reading: `relay-ledger.cjs`)

- **Exclusive writer.** Opening creates `writer` with `wx` (16-byte random nonce), and every snapshot re-verifies its inode and nonce. A second open fails with EEXIST in the same process or another, and nothing reclaims the lock. The scope is per parent directory only, so two parents give two independent ledgers for one relay (disclosed).
- **Exact signed records before submission.** `decode` requires lowercase canonical bytes, `isSigned`, type 2, chain 31337, sender = relay, recipient = account, value 0, empty access list, gas 60000, and calldata equal to the operation digest. New attempts must continue the nonce sequence from the anchor floor. An operation cannot move to another nonce. A replacement must name the latest hash at that nonce and raise both fee caps. Each record links to the SHA-256 of the previous bytes, a separate 32-byte digest is appended per record, and a full reread must agree before return.
- **Partial commit and gaps.**
  - A record file without its digest, a torn record, a missing record, an extra file or a truncated commit file all fail snapshot.
  - The Mac tests cover five of these, using in-place tampering while the writer is open.
- **R28-5: failures leave a lock behind.** `openLedger` creates the lock *before* the first `snapshot()` (lines 160–171). If validation throws, the descriptors close but the new lock stays. After a failed `append`, `failed=true` makes `close()` throw before it can unlink. On disk, a live writer, a crashed writer and a corrupt store that failed validation therefore all look the same: a `writer` file. That fails closed. However, a "clean reopen versus interruption" distinction exists only for a clean `close()`; every other path needs manual, unreviewed reclamation.
- **R28-4: supplied header and rollback.**
  - On reopen, the caller supplies the anchor. The only check is that record `000` equals `bytes({seq:0,…,data:anchor})`, which shows internal consistency, not authenticity. A hand-written store whose header matches a supplied anchor opens.
  - Deleting the last N records and the last 32·N commit bytes leaves a valid, shorter ledger. Restoring an older copy of the whole directory is undetectable.
  - All of this is disclosed in RELAY-LEDGER. The impact is specific: once any positive path exists, a rollback turns "outstanding attempt" into "no record". Today that would read `target_unrecorded`/`predecessor_unknown` and block, so it is harmless now.
- **R28-6: receipt events have no provenance.** `receipt(r)` accepts a caller object and checks only that the hash is a known attempt, the height is above the anchor and the status is 0/1. Attempts must be bound to a collected observation; receipts need not be. A fabricated receipt makes reconciliation report `orphaned_pending` (blocked). Reconciliation cross-checks recorded receipts only at canonical block hashes (line 92).

## 5. Reconciliation (code reading: `relay-reconcile.cjs`; committed Mac traces)

- **Chain pin and provenance.** `anchorFor` asserts the observation is collected for the scope and on chain 31337. Reconciliation re-asserts chain, genesis, the anchor block hash at its height, parent links to the observed head, head stability around the pool samples, and an unchanged ledger tip.
- **Relay nonce 3 and beyond.** The Mac traces start at proved nonce 3 and cover:
  - gaps `[3,4,5]` → `predecessor_unknown`;
  - a mined revert advancing the window;
  - queued higher nonces (`outcome_unknown`);
  - two pending operations (`predecessor_busy`);
  - an attempt beyond the target (`other_attempt_busy`);
  - an unrecorded candidate (`foreign_candidate`) and unrecorded mined use (`foreign_consumption`);
  - orphan → `orphaned_pending`;
  - reinclusion at a new block.

  Each reason maps to an explicit branch (lines 124–143).
- **Signed field mismatch.** `matches()` compares hash, from, to, nonce, type, chainId, value, input, gas, both fee caps, accessList, r, s and v with the ledger's decoded raw bytes. The tests vary six fields (to, input, maxFeePerGas, v, nonce, from). The other eight are checked in code, are untested, and are covered by my unexecuted probe.
- **R28-3: block bodies and receipts are not authenticated.** No reference to `transactionsRoot` or `receiptsRoot` exists. Parent links tie headers together, and the head hash ties them to the proof, but the transaction lists and receipts are whatever the node returns.
  - Omission is caught indirectly: the count against the proof nonce gives `consumption_unverified`.
  - Substitution is not caught. A node can report a recorded attempt as the mined transaction where a foreign one was mined.
  - Recomputing both tries from the returned objects would move trust from bodies to headers. pq-07 already has the trie code.
- **R28-2: abort does not reach real reads.** `restricted()` is `async (method, params) => send(method, params)` (preflight lines 8–11). It drops the third argument, so the `AbortController` signal never reaches EDR. The test "hanging read receives abort signal" substitutes its own provider and bypasses `restricted`. Deadlines still bound the *result* through `Promise.race`, but provider work continues. That is disclosed generally; the dropped plumbing is not.
- **Deadlines.** The defaults are 1500 ms per call and 5000 ms overall, both checked before and after each read. Synchronous decoding cannot be interrupted.
- **No authority to execute.** `result()` hard-codes `action:'blocked'`, `pendingRelay:'unknown'`, `executable:false`, and both modules contain no send method. With synthetic complete intents, `decide` reaches `relay_predecessor_unresolved` (wait) and `relay_conflict` (blocked) for the stable, revert and orphan cases (committed traces).
- **R28-7: decision coupling.**
  - `decide`'s `lowerRelayUnresolved` is computed in the test from `relayNonce < n`, not from reconciliation output, so ledger reasons never feed the decision.
  - The revert and orphan paths stop at `relay_conflict` only because the collector always reports `pendingRelay:'unknown'`.
  - `relay_gap` and `review_revocation` remain unreachable, and decision still has no orphan rule.
- **R28-8: coverage.** The window is at most 32 nonce positions and 32 blocks from a lab-chosen anchor (`hardhat_setNonce` to 3). Nonces before the anchor are outside history. Coverage is one relay key, enrollment is synthetic, and account control or spend nonces are not reconciled.

## 6. Minimum trusted source and account coverage for a non-synthetic local review

1. **Relay key custody bound to the ledger.**
   - The key is generated inside the single ledger writer when the ledger is created, so history starts at the key's first nonce instead of a lab anchor.
   - Signatures are produced only after a durable commit, which makes "record before submit" structural rather than a caller's promise.
   - Key exclusivity must be shown, not assumed.
2. **A tip witness outside the store's administrative domain.** For example, a monotonic counter or an append-only log signed by an independent key, checked on every open. If the witness is missing or behind, open blocks. This is the minimum response to R28-4.
3. **Authenticated chain data.**
   - Headers come from a reviewed checkpoint. For a local node, that means genesis and the full header chain.
   - Bodies and receipts are verified against `transactionsRoot`/`receiptsRoot` (R28-3).
   - Receipt events carry the same provenance as attempts (R28-6).
4. **Account coverage.** Every key that can move the relay nonce must be accounted for, with the key proven exclusive. Every nonce from key creation to head must be reconciled, paging beyond 32 if needed. The account's control and spend nonces and genuine enrolled intents must be included.

Even with all four, the most a positive result can claim is "no known outstanding attempt by this relay for this account". It cannot establish global pool absence, finality or that a public relay behaves the same way.

## 7. Next A3 step: authenticated relay custody and full-history reconciliation, one packet

1. A ledger-owned signer: a fresh key per ledger and sign-after-commit.
2. An external monotonic witness in a simulated second domain. Add tests for:
   - coordinated truncation;
   - whole-store restore;
   - a forged supplied header;
   - a sticky lock after a failed open or append (R28-5), with a documented reclamation review.
3. Verification of `transactionsRoot` and `receiptsRoot`, and receipt provenance.
4. Forward the abort signal through `restricted()`, with an EDR-path test.
5. Full-history coverage from key creation, including account control and spend nonces. Reconciliation output feeds `decide` through `lowerRelayUnresolved` and pending state, with every outcome still blocked or waiting.
6. Linux reproduction evidence a reviewer can check: either commit the CI run ID with the Linux `edr-comparison` and `relay-tests` artefacts, or supply an offline tarball of the locked packages for linux arm64/x64. Also tests for the eight unexercised signed fields.

Exit criteria for the packet: every row is a named block or wait; no `clear_local`; no execution path.

## 8. Gates

- A3 has no supported positive path. The local evidence on Linux is not reproduced.
- A2, A4–A6, F1, F2 and F02-06 remain open, as do adoption, execution, custody and physical validation. Unknowns stay blocked.

## 9. Files

| File | Purpose |
|---|---|
| `REVIEW.md` | this review |
| `pq18-reviewed.sha256` | 194-entry manifest at `9dc84bf` |
| `reproduced-counts.txt` | what actually ran (120) and what did not |
| `claude28-edr-unavailable.txt` | npm 403 evidence, empty native package, module-load failures |
| `claude28-relay-probe.cjs` | unexecuted probe; the test plan for §4–§5 |
