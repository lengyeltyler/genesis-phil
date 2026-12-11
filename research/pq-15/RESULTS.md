# Phil PQ-15 results — December 8, 2026

Prepared the combined design for external adversarial review and fixed a local-service availability issue found during Codex self-review. Malformed credentials could terminate earlier service entry points. The new PQ-15 entry point safely rejects them and remains available. It preserves the existing session format and signing/recovery behavior.

Validation: the focused before/after HTTP test reproduced the old failure and verified the corrected behavior. All 29 combined coordinator/recovery integration checks passed against the new entry point. HTTP tests isolate real routing with a stubbed wallet; integration tests use real disposable signatures and the local EVM. These are separate kinds of evidence.

Use `research/pq-15/server.cjs` going forward in place of PQ-13/PQ-14 server entry points. Arguments and the existing interface/recovery tools are unchanged. Older milestone files are retained only for reproducibility; all 204 prior research files were verified unchanged before the roadmap update.

The Claude handoff is ready in `CLAUDE-REVIEW-PROMPT.txt` and the cumulative packet includes a SHA-256 manifest. No new Claude review has been submitted or received: desktop-control tools and a Claude CLI were unavailable in this session. Claude's prior PQ-01–PQ-03 feedback is preserved and is not approval of later milestones.

The professional audit/independent review gate remains open. Paired rollback, same-host signer concentration, trusted checkpoint/RPC assumptions, recovery interruption, physical-device validation, production backup policy, gas-bound assurance and leanPCS/privacy integration remain unresolved. No real assets, user keys or public-network deployments were used. Test processes were stopped and private temporary fixtures removed.
