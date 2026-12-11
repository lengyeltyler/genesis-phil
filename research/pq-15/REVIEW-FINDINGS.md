# Combined-design pre-review — Codex, December 8, 2026

This is implementation self-review, not independent review or a cryptographic audit. Claude's existing review covers PQ-01–PQ-03. No new Claude feedback has been obtained: the current tool session exposes neither desktop control nor a Claude CLI, although the desktop app is installed.

## F15-01 — unauthenticated local service termination (medium, availability)

Affected entry points: `pq-12/server.cjs`, `pq-13/server.cjs` and `pq-14/server.cjs`. Their authorization check compares JavaScript string lengths, then passes UTF-8 encoded buffers to `crypto.timingSafeEqual`. Equal character counts do not ensure equal buffer byte lengths. A raw Latin-1 authorization header containing 64 repeated non-ASCII characters after the bearer prefix has the expected character count but produces a longer UTF-8 buffer.

The comparison throws `ERR_CRYPTO_TIMING_SAFE_EQUAL_LENGTH` before the request handler's try/catch. With the tested Node 22.14.0 behavior, this unhandled rejection terminates the service. The attacker does not need the bearer credential. The service listens on loopback, so this finding requires local access to that port; it is not evidence of an Internet-accessible attack or signature forgery. Termination leaves the service lock, interrupts availability and requires recovery.

### Reproduction and correction

`http-tests.cjs` sends raw HTTP bytes to the actual server routing. Its workflow dependency is deliberately stubbed: this isolates the network error boundary and makes no cryptographic or chain-validation claim. The old PQ-14 entry point exits with code 1 and leaves its service lock. The new `pq-15/server.cjs` converts both inputs to buffers first, compares their byte lengths, and invokes the constant-time comparison only when lengths match. It returns 403 for malformed credentials, remains alive, accepts a correct credential and stops cleanly.

The first probe used the HTTP client's normal header serialization, which did not reproduce the required wire encoding. The recorded reproducer uses an explicit Latin-1 byte buffer. Both recorded before/after results come from that corrected reproducer.

Older milestone sources are preserved for reproduction; use the PQ-15 server entry point going forward. The fix does not change signing authority, contracts, the encrypted vault or the recovery policy.

## Review gates still open

- Paired/coherent rollback can pass local integrity checks. Authenticated encryption and hashes are not trusted monotonic storage.
- A single coordinator unlock controls both same-host test signers. This is not independent custody or two-device authorization.
- The checkpoint publisher and local RPC remain trusted; receipt checks are not Ethereum consensus/finality verification.
- Quarantine is not multi-file atomic. Recovery-tool interruption can strand its own guard. Missing/mismatched signer witnesses are intentionally not reconstructed.
- Two compromised keys retain quorum authority; recovery delays do not repair that compromise. Competing quorums can sustain a freeze.
- Password/backup policy, full chain restart, actual power-loss behavior, physical isolation, independently established gas limits and production migration remain unresolved.
- The wallet has no private-transfer protocol or leanPCS integration. Future proof integration must not silently weaken the direct authorization path or reveal private-transfer data through fallback.

These are release blockers or accepted research limitations, not findings newly attributed to Claude. The external review brief asks the reviewer to challenge both these assumptions and the code implementing them.
