# Phil PQ-14 results — December 8, 2026

Completed guided offline recovery for interrupted local sessions. The tool checks the encrypted vault, signer/witness pairs, saved journals and lock owners. It offers quarantine only when the checked state is consistent and every discovered owner is confirmed stopped by the operating system. An exact plan confirmation and a fresh inspection precede any change.

29 integration checks and 6 guard checks passed. An interrupted session resumed after its service, signer and journal action locks were moved byte-for-byte into a private evidence directory. The vault, witness and journal bytes remained unchanged. The resumed coordinator completed the original transaction with the same hash after explicit retry approval.

Refusal tests cover a live coordinator, live signer, incorrect password, changed plan, mismatched witness, empty unidentifiable writer lock, malformed journal, symlinked witness and nonprivate directory. The shared guard excludes cooperating service startup during recovery. A recovery guard abandoned by the recovery tool itself remains blocked for manual diagnosis.

All 195 research files from the previous packet were verified unchanged before the roadmap progress update. PQ-14 supplies a new coordinator entry point using the guard and reuses the existing PQ-13 workflow. Cryptographic contracts, signer algorithms and dependencies are unchanged. Test processes were stopped, private fixtures cleaned up, and the research packet contains only source, documentation and public evidence.

This is not automatic repair: it never recreates a witness, chooses an old backup, resets a vault, deletes an uncertain journal or broadcasts a transaction. Quarantine preserves lock evidence but is not multi-file atomic. Consistent old state can still evade rollback detection. Same-host trust, a surviving separate chain, production backup policy, physical testing and independent review remain open.

Next: independent adversarial review of the combined authorization, persistence and recovery design before extending it further. LeanPCS/privacy remains a separate research track. Codex implemented and self-reviewed this milestone; Claude has not reviewed PQ-14.
