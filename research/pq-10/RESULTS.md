# Phil PQ-10 results — December 8, 2026

Completed a disposable terminal workflow integrating the existing PQ-09 account, proof review and encrypted SLH-DSA signers. Production Phil remains unchanged.

14 automated integration checks passed using real test signatures and a local EVM. Evidence includes ETH and token transfers, distinct signer confirmations, refusal of partial/duplicate/forged approvals, accepted broadcast with a lost reply, asset failure despite a successful outer receipt, fee-induced outer revert, spending revocation and confirmation downgrade after local rollback.

The interactive CLI was smoke-tested in a terminal through startup, prepare and review. Automated tests exercised signing and submission through the same workflow engine; this is not a human usability study or separate-device rehearsal.

Prior PQ-09 archive comparison: all 154 research files unchanged. No new dependencies or Solidity changes. Test keys and encrypted stores are temporary and excluded from the research packet.

Run the attached launcher, or from the repository root run `node research/pq-10/cli.cjs`. Startup may take roughly a minute. The workflow guide contains the commands and exact confirmation steps. This is a local rehearsal with fixed test recipients and amounts.

Next software milestone: persist the public operation and precomputed transaction hash before broadcast, then test restart after submission ambiguity, exact-transaction rebroadcast, and reorg recovery. The current journal is memory-only and cannot provide recovery after process exit.

Independent review, physical isolation, public-network finality trust, paired rollback, backup policy and a proven worst-case gas bound remain unresolved. This milestone is Codex implementation self-review, not a new Claude review or an audit.
