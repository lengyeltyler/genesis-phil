# Claude review 15 response

December 12, 2026 UTC. Claude independently reproduced all 411 checks on Linux at d9ab6de241c9b006455ac8c3d4628e2dbdfb457f, including the 284 previously blocked on Mac. Claude reported no codec correctness or safety bug. Its independent probe checked 2,016 ancestor positions and 320 sampled pairs. The probe also demonstrated that absent intermediate records cannot be proven from two endpoints. This new experiment awaits review.

Before editing, the 93 review hashes, 70 checkpoint entries, 38 source hashes and 30 pinned modules all matched. The five original review files are preserved in ../pq-review-claude-15. Its historical probe uses the previous shared encryption domain and belongs with d9ab6de only.

## Decisions and implementation

- R15-1. The compact v3 record wrapper costs 218 bytes plus twice the plaintext length. A 524,288-byte record therefore permits 262,035 bytes of complete plaintext. A journal validated at the separate 2 MiB logical cap may still be too large. Two maximum records produce 1,398,104 base64 bytes. With 24 bytes of JSON framing and 223 bytes of encrypted wrapper, the sealed stage is at most 2,796,479 bytes. This leaves 349,249 bytes under 3 MiB. The 2 MiB export proposal remains blocked. See JOURNAL-V3-PROPOSAL.md for the exact formulas.
- R15-2. The new stage requires the supplied current bytes to equal the decoded before image and verifies exactly one adjacent transition. Longer-gap classifier labels remain diagnostic only. A future existing-snapshot update must verify the immediate parent. No export writer exists.
- R15-3. The isolated v3 envelope binds domain, type, canonical scope hash and store ID as authenticated data. No previous experimental ciphertext is accepted or migrated. Separate negative tests relabel types and the old PQ-16 schema so authentication itself must reject them. The low-level envelope helper does no journal validation. Only the record and stage codecs enforce semantics. The runtime shared-domain issue remains open.
- R15-4. The literal ASCII member-count guard derives its count from both field lists. Escaped names and hidden duplicate members have explicit regression checks. Revisit the guard before adding any field that can include colons or escapes.
- R15-5. The active Mac checkout is Documents/ChatGPT/PhilPQ/genesis-phil. It produced d9ab6de and matched GitHub before this work. Claude reached the older Documents/Codex checkout at 68533db with untracked reviews 14 and 15. That checkout was left intact. Review a fresh copy of the GitHub branch and identify HEAD before testing.

## Evidence and limits

Fresh macOS arm64 Node v22.14.0 passes total 149 across four suites. Stage 21 and codec 36 use disposable fixtures, actual collector logic over a synthetic provider and placeholder inner signatures. The maximum vector pads valid outer JSON with spaces before deriving the next parent digest. It exercises the exact wire limit. A separate synthetic string exercises the record plaintext boundary. Byte helpers 26 and observation/model 66 also passed.

The other eleven suites contribute 284 prior results only. Local /bin/ps remains restricted. Recorded total is 433 across fifteen suites. The 14 assembler flow checks use a fabricated clear pool. Real acquisition still cannot produce a ready plan.

No file installation, recovery replay, scanner, registration, export, migration, signing or broadcast integration. Source version rejection, single recovery dispatch, setup and recovery interruption, quotas, rollback, malicious password holders, provider trust, inner signatures, account dependencies, execution lease, F02-06 and physical custody/reboot/power loss remain open. Unlock optimization stays deferred.
