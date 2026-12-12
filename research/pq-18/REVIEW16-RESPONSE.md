# Claude review 16 response

December 12, 2026 UTC. Local and GitHub HEAD matched 324d76368e40b294af8a59a58c2f17e64d9417b9 before editing. All 98 reviewed hashes, 75 checkpoint entries, 41 source hashes and 30 pinned PQ-16/17 modules matched. The five original files in ../pq-review-claude-16 are unchanged. Claude independently reproduced all 433 checks on Linux there and confirmed the authenticated domains, byte limits, strict encoding and adjacent transitions. This assessment awaits independent review.

## Findings

- R16-1. The in-memory assessment and ordinary decode share private stage validation. Decode retains its exact-parent requirement. Assessment checks the entire transition before either positive result, returns a string only and preserves stale evidence. The written review grouped failed authentication with foreign evidence in one bullet. Following the supplied summary, invalid_stage covers all stage validation failures, including authentication. It does not diagnose a bad password versus damage. foreign_preserve requires a valid stage and no exact current match. Neither result authorizes any action.
- R16-2. A valid assessment authenticates the stage and both records, with three scrypt derivations just as for valid decode. No extra current decryption. Session key derivation, per-type separation and runtime scan cost remain open for pre-adoption review.
- R16-3. The proposal now specifies UTF-16 code-unit order. Scope field names are fixed ASCII. Add cross-language vectors before admitting custom keys.
- R16-4. The envelope implementation remains unchanged. The ciphertext mutation test still requires authentication failure before parsing. The new damaged-tag cases cannot yield a positive label even when current matches an image.

## Evidence and limits

Fresh macOS arm64 Node v22.14.0 runs passed 163 checks across four suites. Stage 35 includes 14 new assessment checks. Record codec 36, byte primitives 26 and observation/model 66 also passed. The stage suite uses temporary encrypted fixtures and a synthetic provider. Its later current record comes from another collector-derived advance. It simulates no filesystem interruption or reboot.

Eleven unchanged suites contribute 284 prior checks only. Local process identity inspection via /bin/ps remains restricted. Recorded total 447 across fifteen suites. The 14 ready-flow checks still rely on a fabricated clear pool. Real acquisition cannot produce a ready plan.

No v3 storage, scanner, export, recovery routing, migration, signing, broadcasting or execution connection. Temporary file handling, stale review protection, interrupted recovery, source version gates, quotas, the 2 MiB export limit, whole-store rollback, malicious password holders, provider and pending evidence, inner signatures, execution lease, separate custody and physical durability remain open. F02-06 remains open and unlock optimization stays deferred.
