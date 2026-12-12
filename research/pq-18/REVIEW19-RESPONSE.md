# Claude review 19 response

December 12, 2026 UTC. Local and GitHub HEAD matched 72a9d5dbea8d5373b465eb87fe36314fe524d234 before editing. All 101 review hashes, 78 checkpoint entries, 41 source hashes and 30 baseline pins matched. All six files in ../pq-review-claude-19 are unchanged. Claude reproduced 487 previous checks across fifteen Linux suites, confirmed five exact digests independently at the stage capacity boundary and reported no correctness or safety bugs. The new session awaits independent review.

## Findings

- R19-1. openReviewSession captures its own private review from one trusted synchronous source of raw evidence. It rejects outside reviews. Its sole method decide consumes the attempt before reading again. The original label is available only on an unchanged recheck. The lower-level comparison can still match copied values. It confers no provenance and is never an external review input to a session.
- R19-2. contextDigest binds the canonical scope hash, pinned store ID, encryption domain and record, envelope and stage schemas. Recheck names contextDigest first when changed. Password-only changes fail authentication without becoming a public password fingerprint. The envelope and codec export their existing schema constants. Encryption and wire formats are unchanged.
- R19-3. A regression test demonstrates the change-and-restore limitation. The callback is a test abstraction. There is no actual lock, exclusion against concurrent sessions, freshness deadline or guarantee of honest observation. JOURNAL-V3-PROPOSAL.md records prerequisites for a real lock-bound review.
- R19-4. Public context hashing adds no key derivation. The prior review measured three to five scrypt calls per valid observation. Two observations therefore budget six to ten. No KDF or unlock optimization was attempted.

## Evidence and limits

Fresh macOS arm64 Node v22.14.0 passes total 218 across four suites. Stage 90 includes 15 new checks covering context identity, equivalent key order, password exclusion, forged reviews, observation changes and failures, one-shot decisions, nested calls and the restoration limitation. Record codec 36, byte primitives 26 and observation/model 66 also passed. These use disposable encrypted fixtures and synthetic chain evidence. No physical or filesystem locking result follows.

Eleven unchanged suites contribute 284 prior checks only. Local process identity inspection via /bin/ps remains restricted. Recorded total 502 across fifteen suites. The 14 assembler ready-flow checks still use a fabricated clear pool. Real acquisition cannot produce a ready plan.

No v3 runtime integration. Authority and registration reinspection, full inventories, continuous locking, recovery routing, explicit confirmation, interruptions, export sizing and quotas, rollback, malicious password holders, provider and pending evidence, inner signatures, execution lease, custody, physical reboot and power-loss tests remain open. No migration, signing, broadcast or execution connection. F02-06 remains open.
