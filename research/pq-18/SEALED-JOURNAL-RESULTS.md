# Sealed journal persistence results

Codex, December 11, 2026. Independent review pending.

Implemented a new per-operation sealed journal store, exact-scope authentication, bounded revisions/files, authenticated staged roll-forward and reviewed stopped-lock quarantine. Writer updates come only from the actual collector's scoped observations. The scanner now authenticates a sealed journal under the source session password and expected source/store/operation/public binding before using it. Unsealed observation journals remain refused.

No real source was migrated or registered. Tests explicitly export a committed envelope into a disposable source fixture; no automatic export/adoption path or live wallet writer is connected. Signing and broadcasting remain disconnected and pending-pool state remains unknown.

## Fresh validation

| Suite | Passed |
|---|---:|
| Sealed journal store | 26 |
| Actual process exits and recovery | 4 |
| Offline evidence regressions | 33 |
| Assembler actual acquisition regressions | 32 |
| Inclusion/refusal regressions | 32 |
| Assembler stand-in flow regressions | 14 |

**141 checks passed in this change.** The unchanged observation/model (66), authority (13), plan-store (54) and prior process-crash suite (27) retain 160 earlier recorded passes, not fresh reruns. Recorded total is 301. Claude's last independent reproduction covered the earlier 261-check baseline; these new changes and review-07 containment fixes await review.

The four child exits occur after stage write, temporary-record write, record rename and stage removal. Recovery preserves exact stopped-owner lock evidence and authenticates the transition before rolling forward. Tests also refuse wrong passwords/scopes, altered ciphertext, unsealed formats, invalid authenticated revisions/previous digests, torn stages, size/revision exhaustion and live/unknown lock clearance.

## Limits

Per operation: record 512 KiB, stage 3 MiB, metadata 32 KiB, maximum revision 64; lock archive 32 files, each at most 64 KiB. Initialization, guard publication, interrupted quarantine, stale recovery-guard takeover, torn-stage abandonment, physical power loss and real reboot are not covered by the four crash cases. No global session-wide disk quota or live export/adoption transaction exists yet.

Sealing proves keyed integrity, not independent writer attestation, chain finality, protection from a session-password holder or whole-directory rollback. The scanner authenticates exported snapshots but does not verify that they are the latest revision in the standalone store. These limitations prevent claiming R7-1/F1/F2/F02-06 closed for production adoption. See SEALED-JOURNAL-STORE.md.

Next: independent review of the containment and sealed-store changes, then a versioned source-session adoption/export policy and recovery for the remaining interruption cases. Live read-only RPC/ancestry/pending policy and independent signature/custody checks precede any execution bridge.
