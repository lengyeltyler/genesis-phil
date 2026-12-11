# Phil PQ-12 results — December 8, 2026

Completed a separate local lab service and a reconnecting terminal interface. Closing the interface leaves the chain, coordinator and disposable test signers running. Reopening the same session recovers existing requests, partial signatures and transaction status.

19 integration checks passed using fresh client processes. They cover reopening between review/signature steps, refusal of incomplete or unapproved submissions, client termination after submission, reconciliation by a new client, exact-byte retry after a pre-broadcast interruption, invalid credentials/session IDs, connection-file permissions, browser-origin rejection and refusal to expose arbitrary chain RPC methods. A stopped service fails closed instead of silently creating a replacement chain.

The test uses the unchanged PQ-11 workflow and real SLH-DSA test signatures against the local EVM. CLI help and stop-command syntax were checked; interactive human usability was not evaluated. All 172 prior archived research files were verified unchanged before adding the roadmap progress entry. No production code, cryptography or dependencies changed.

Delivered: local service, reconnecting CLI, deliberate stop command, process-based integration test and public evidence. Test services were stopped and temporary session/signing files cleaned up. Connection credentials, raw signed journals and private keys are excluded from the packet.

This establishes interface restart while the separate service stays running. It does not establish service/node restart, power-loss recovery or hardware isolation. The same-host service still holds the test signers and coordinates their approvals. LeanPCS/privacy remains a separate roadmap track.

Next: durable coordinator state reconstruction and an explicit key-unlock/recovery policy for service restart, including abandoned-lock handling. This milestone was implemented and self-reviewed by Codex; Claude has not reviewed it.
