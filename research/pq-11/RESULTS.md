# Phil PQ-11 results — December 8, 2026

Implemented durable submission journaling and separate-process recovery. The signed transaction is saved before broadcast. Recovery can identify the exact transaction without wallet or relay private keys, and retries require explicit confirmation of the same hash and resend only the original bytes.

## Validation

17 recovery checks and 14 workflow regressions passed. Tests include an actual recovery-process termination after chain acceptance but before status persistence; a fresh process recovers the receipt after explicit clearance of the dead worker's lock. The suite also checks missing receipts, wrong confirmations, duplicate inclusion, modified/truncated records, wrong chain bindings, asset failure inside a successful receipt and a confirmed revocation removed by rollback.

All 161 research files from the PQ-10 packet remain byte-for-byte unchanged. No contract, signature algorithm or dependency changes. The optional CLI gained an explicit retry command; its help path was checked, while end-to-end behavior was tested through the same engine.

## Scope and next step

This is recovery of the submission process while the local chain stays alive, not full wallet restart or whole-machine crash recovery. The interactive rehearsal still owns an in-process chain. Next: run the lab node separately and add coordinator resume plus an understandable abandoned-lock recovery flow.

Journals contain broadcast-capable signed transactions and require careful handling. Test journals and temporary signer stores were deleted; the delivered packet excludes them. File permissions and fsync/rename do not establish resistance to hostile local rollback or actual power-loss safety.

Production Phil remains untouched. Public-network finality, independent review, physical-device isolation, paired signer rollback, recovery/backup policy and proven worst-case resource bounds remain open. LeanPCS/privacy work remains on the roadmap; no privacy capability was added here. This is Codex implementation self-review, not new Claude feedback.
