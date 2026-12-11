# Phil PQ-13 results — December 8, 2026

Completed restartable coordinator storage and explicit signer unlock. The local EVM now runs separately. A coordinator restart attaches to the existing account, starts locked, and restores requests, partial approvals and submission history only after successful unlock.

## Validation

16 restart integration checks and 9 storage checks passed. The restart suite includes an actual process exit immediately after saving a transaction journal but before updating the coordinator vault. A new coordinator, after explicit dead-worker lock clearance and password unlock, imports that journal into the original signed intent and retries the identical transaction hash. No replacement account or transaction is silently generated.

Other checks cover incorrect passwords without state rewrites, restored partial approvals, reconciliation after submission, duplicate refusal, explicit relock and refusal of a second active coordinator. Storage checks cover authenticated encryption, changed ciphertext/tag/IV/salt, incorrect passwords, private-file permissions and reopening an atomic replacement. The hidden password-input helper was tested in a terminal and did not echo its input.

All 181 research files from the previous packet were verified unchanged before updating the roadmap. Existing cryptographic contracts, signature algorithms and dependencies remain unchanged. Test processes were stopped and temporary private sessions deleted. The delivered packet contains source, documentation and public results only.

## Limits and next work

The separate disposable chain must remain running. This is coordinator restart, not full-chain restart, hardware isolation, power-loss certification or production custody. One lab unlock grants access to both same-host test signers. Valid old encrypted vaults can still be replayed; signer/witness paired rollback remains unresolved. Abandoned locks are not automatically removed, and signer/journal critical-section crashes still need a reviewed recovery procedure.

Next: a recovery workflow that explains these inconsistent-state and abandoned-lock conditions and tests them without silently discarding evidence, followed by independent review of the combined design. LeanPCS/privacy remains a separate roadmap track; it is not provided by this milestone.

Implementation/self-review: Codex. Claude has not reviewed PQ-13. No public network, user keys or real assets were used.
