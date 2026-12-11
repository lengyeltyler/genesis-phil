# Claude review 14 response

On December 11, 2026, the local checkout and GitHub branch both pointed to 68533dbf2efd3bf673f5295b2baa211dcf9a4a18. Before editing, all 89 review hashes, 65 checkpoint hashes, 36 source hashes and 30 PQ-16/17 Mac baseline pins matched. The three files in ../pq-review-claude-14 are unchanged. Verify that historical manifest against its parent checkpoint. Claude reproduced 376 checks across thirteen suites on Linux there and reported no correctness or safety bug. The new codec awaits review.

## Findings

- R14-1. The standalone codec captures a bounded private copy before parsing. Its frozen result exposes a copying bytes getter, SHA-256 digest and canonical base64. A no-op keeps the input bytes. The tests mutate both the original input and a returned buffer. A future writer must preserve the same private ownership through installation and recovery.
- R14-2. The codec uses exact-bytes.MAX_BYTES for both reads and new envelopes. The unchanged v2 runtime has its own 512 KiB limit. Review both before any size change.
- R14-3. Existing runtime cost remains eight scrypt calls per operation per scan, sixteen per two-scan round. No unlock optimization.

## Evidence

Fresh macOS arm64 Node v22.14.0 passes total 127. The new 35 checks use synthetic chain data, actual collector transitions, temporary encrypted fixtures and placeholder inner signatures. The 26 byte checks and 66 observation/model checks ran in a disposable copy and reproduced their result files byte for byte.

All eleven other reruns failed to complete. Authority, assembler, evidence, inclusion, plan, plan crash, sealed journal, sealed crash, snapshot classifier and identity tests reported /bin/ps EPERM at the process identity boundary. Assembler flow returned unavailable at initial evidence acquisition before the fabricated clear-pool path. No locks were stubbed. Keep those 284 checks as prior evidence only. Recorded total is 411 across fourteen suites. Real pending occupancy remains unknown and real acquisition cannot issue a ready plan.

## Remaining gates

No runtime format change. The codec cannot authorize an export or prove global freshness. Review 14's remaining issues continue, including shared encryption domain, setup and recovery interruptions, source version refusal and single recovery dispatch, quotas, whole-store rollback, malicious password holders, provider trust, inner signatures, account-wide dependencies, execution lease and F02-06. Separate custody, physical isolation, reboot and power-loss evidence are outstanding. No migration, password change, signing, broadcast or execution integration.
