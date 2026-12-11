# Claude review 02 — verification and remediation order

December 8, 2026. Claude's supplied review is accepted as an independent adversarial engineering review, not a professional audit or safety certification. Codex has now checked the findings below against the local evidence. No implementation fixes are claimed by this intake.

## Verified intake

- The pasted review exactly matches `research/pq-review-claude-02/REVIEW.md`.
- All 157 files in Claude's reviewed-source manifest match. Manifest SHA-256: `a0095cfee8f42168ce4500369ec89635be3dcb5c899d076f38eda234b62a1461`.
- All 215 payload files in the PQ-15 research packet match its manifest and the local checkout. This closes the packet-comparison gap Claude identified.
- Codex reran copies of Claude's capacity, crash/lock and HTTP tests on the Mac, retaining Claude's originals and outputs untouched. Reproductions are in `research/review02-intake/results`.
- Capacity: 31 synthetic operations readable; operation 32 writes 4,282,122 bytes and then fails the 4 MiB read cap. The signer-size model fits 64 intents before exceeding 2 MiB. These are fixture-dependent thresholds, not proven exact limits for every real transaction.
- Crash/lock/reorg/paired-rollback cases reproduce. The foreign-owner test demonstrates that an invisible PID is treated as stopped; it does not establish that this workspace is actually cloud-synced or that a real foreign process was running.
- HTTP cases reproduce, including the corrected malformed-credential handling and the single-client approval route. Their wallet is stubbed; cryptographic quorum compromise was established by composition/source review, not an end-to-end hostile signing experiment.
- The independent verifier gas estimate was not rerun in this intake. It remains Claude's estimate, not a proof or a consensus-fork guarantee.

## Disposition

| Finding | Decision |
|---|---|
| F02-01 vault capacity | Confirmed. Highest-priority persistence fix. Enforce symmetric read/write bounds and preserve the last readable state; bound retained operation data and separate recoverable key-unlock material from growing history. |
| F02-02 signer capacity | Confirmed size-growth mechanism. Compact only below an authenticated/proven epoch/nonce floor; retain current-nonce conflict and revocation protection. A monotonic floor does not itself solve rollback of the entire state/witness pair. |
| F02-03 same-host authority/checkpoints | Accepted. Typed HTTP strings are confirmation syntax, not proof of a human or independent signer. The coordinator-signed checkpoint is not independent of that coordinator. Correct UI wording; do not present idle relock or another same-user process as independent custody. |
| F02-04 incomplete lock creation | Reproduced. Publish complete owner records atomically, then test process death at each boundary. Define recovery for writer, service and recovery-guard locks without guessing owners. |
| F02-05 foreign PID/namespace | Accepted conditional defect. Bind locks to a deployment host/boot/process identity and reject foreign or ambiguous identities. Local ESRCH alone is insufficient. Filesystem placement policy needs enforcement; no cloud-sync claim is made about this machine. |
| F02-06 reorg dead end | Reproduced at the journal layer; workflow blocking confirmed statically. Add explicit state transitions and fresh chain evidence for retry/abandonment. Test real local-chain rollback and relay-nonce consumption; never equate local depth with Ethereum finality. |
| F02-07 verifier gas budget | Accepted design risk, estimate remains unproven. Evaluate a larger bounded budget and migration in a new contract version. Do not blindly forward all gas: preserve verifier-failure isolation and downstream gas reserves, then remeasure adversarial paths. |
| F02-08 paired rollback | Reconfirmed. Current unconsumed-nonce equivocation remains possible; old consumed nonces are still rejected against current proven state. Requires a separate trusted monotonic anchor. |
| F02-09 relay fee ceiling | Accepted. Bound relay price and total exposure and require explicit approval of changes. |
| F02-10 KDF/backup policy | Accepted as a release gate. Calibrate stronger parameters, version them, and define backup/unlock recovery rather than treating a single parameter increase as a complete solution. |
| F02-11 abandonment cost | Accepted UX/design cost. Explain that abandoning or expiring a signed intent can require on-chain revocation before changing the intent at that nonce. |

## Build order and acceptance gates

1. Bounded persistence first: reject oversize writes before replacing readable files or broadcasting; separate unlock material, compact terminal coordinator history, and compact consumed signer intents with an explicit floor. Verify 100+ coordinator operations across lock/unlock/restart and a 500-signature signer soak, plus current-nonce equivocation/refusal after compaction. Test stale checkpoints and rollback boundaries. Keep real-chain evidence distinct from synthetic storage-size tests.
2. Owner-complete, host-bound locks and explicit interrupted-recovery behavior. Re-run Claude's crash cases, expecting recoverable known-owner interruptions and refusal for foreign/unknown writers. Do not weaken cooperation guards to get tests green.
3. Correct trust/approval UX and design the independent approval/publisher boundary. Idle relock is useful hygiene but does not create device independence. A single token must not obtain both approvals through the normal coordinator HTTP route in the separated design.
4. Define reorg/finality and fee policies; test both retry and consumed-relay-nonce cases without disabling revocation or authorizing a new transaction silently.
5. New-version gas/migration validation and production password/backup policy. Independent review must assess the resulting changes before any production-readiness claim.

LeanPCS/privacy integration stays behind these fixes. Future aggregation changes the verification trust model and needs explicit account/version migration and algorithm-appropriate keys. No compatibility evidence can be produced for an unpinned leanPCS specification. The June/BN254 statements remain attributed to the user-supplied post, not facts established by this review intake.

The earlier passing tests were too short to expose the capacity cliffs. They still substantiate their tested cases, but do not establish unlimited lifetime, complete crash recovery, independent custody or production safety. The next build should address bounded persistence rather than add more features.
