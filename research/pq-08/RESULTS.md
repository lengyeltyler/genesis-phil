# Phil PQ-08: persistent signer and restart milestone

Completed December 8, 2026. A new local research signer stores test keys encrypted, authenticates checkpoint updates from a pinned lab publisher, preserves spending intent across restarts, and restores backups against a separate current witness. Two real SLH-authorized transfers completed using keys loaded from encrypted files in fresh child processes.

## Implemented

- AES-256-GCM encrypted state with authenticated version/KDF metadata, fresh salt/IV, private file permissions, durable atomic file replacement, and a separate witness identifying the expected revision and ciphertext hash.
- Dedicated SLH-signed checkpoint updates, with a publisher public key pinned at setup. Enrollment cannot change through an update; old or conflicting checkpoints are refused.
- Exact spending intent persisted before signing. A different digest at the same epoch/spending nonce is refused after restart. A completed signature response is saved before release and can be returned identically after interruption.
- Every signing attempt still uses PQ-07's proof-backed review and full-digest confirmation. Cached signatures do not bypass freshness or confirmation. An uploaded unsigned review receipt is not used as authority.
- Backup export and fail-closed restoration, requiring a missing active state and a matching current witness.

## Test results

The **49 prior proof/review refusal cases** passed again. **17 persistence scenarios** were exercised, including controlled interruptions and the deliberately undetected paired-rollback case:

| Scenario | Observed result |
|---|---|
| wrong restoration password | refused |
| unauthorized checkpoint signature | refused |
| signed same-height checkpoint conflict | refused |
| publisher cannot change pinned enrollment | refused |
| local user declines signing | refused |
| interruption after durable intent | refused |
| conflicting spend after restart | refused |
| interruption after durable signature response | refused |
| fresh process resumes exact durable response | passed |
| old encrypted state with current witness | refused |
| paired state+witness rollback negative control | NOT detected; independent witness integrity is required |
| stale backup cannot restore against current witness | refused |
| corrupted encrypted backup | refused |
| stale lock is not automatically removed | refused |
| incomplete two-file commit | refused |
| signed lower checkpoint after advancement | refused |
| latest backup restoration preserves two spending intents | passed |

Revision and intent counts were checked after injected interruptions. Independent child processes resumed the stored state; the resumed response matched the saved signature exactly. The latest restored backup retained both spending intents and the same public key. State/witness file permissions were checked as 0600. These tests are not a power-loss or filesystem durability certification.

| Real reviewed transfer using persistent test signers | Receipt gas |
|---|---:|
| ETH | 3,406,420 |
| Lab ERC-20 | 3,439,985 |

Both transfers verified signatures locally, used proved current keys, emitted success events, changed the exact recipient balances, paid the exact signed fee, and retained replay protection. Gas values are individual random-signature samples, not worst-case bounds. Wallet contract sources were unchanged.

## Critical limits established, not hidden

**Paired rollback is not prevented.** Restoring an old encrypted state AND its old witness was accepted in the negative-control test. A local checksum file is not an independent anti-rollback anchor. State-only rollback detection assumes the current witness remains intact and trustworthy. Production protection needs independently protected monotonic state or a separately trusted witness/recovery protocol.

**Two files are not one atomic transaction.** State and witness writes are individually durable, but interruption between them creates a mismatch and blocks signing. The lab has no automatic reconciliation. Old backup restoration against a newer witness also refuses. Without a matching current backup, a production recovery protocol is still needed; discarding history or rewriting the witness from an arbitrary backup would defeat the safeguards.

**Publisher authentication is not consensus validation.** A publisher signature identifies the source of a checkpoint, not whether that checkpoint is correct Ethereum state. The publisher key and enrollment are trusted setup inputs. The dedicated publisher has no on-chain spending authority, but its correctness and availability are assumptions. Publisher rotation, independent root distribution, finalized-header verification and reorg handling remain unimplemented.

**This is not a production password or hardware signer.** Tests used random high-entropy passwords and a fixed lab scrypt configuration. Human-password KDF policy, secure UI/password entry, hardware protection, physical separation and reliable memory erasure are not established. The worker auto-confirms only for disposable automated tests; it must not be used as a production unattended signer.

The intent ledger is conservative: conflicts remain blocked even if a prior request expires. Its 2 MiB storage limit fails closed; safe pruning, deliberate replacement and recovery policies remain future work.

## Next software step

Review the persistent-state and checkpoint protocol independently, then specify spending-request revocation/replacement and recoverable witness updates before building the user-facing signer around them. This can continue without physical devices, while keeping the unresolved operational assumptions explicit.

## Reproduction and artifacts

Run `node ../pq-08/run.cjs` from PQ-01 after installing the pinned PQ-01/PQ-07 dependencies. `README.md` documents storage, interruption, restoration and trust behavior. `CHECKPOINT-FORMAT.md` defines the versioned update message. `results/pq08.json` contains public evidence; source hashes and the research packet manifest tie it to the files provided.

All encrypted test stores, backups and passwords were confined to a private temporary directory and removed after the run. No private keys, encrypted backups or passwords are delivered. There were no real funds, public deployments, user keys, pushes or merges. Production Phil and earlier milestone files remain unchanged. Existing dependency advisories, independent audit requirements and gas-bound limitations remain. Claude has not reviewed PQ-08.
