# PQ-15: pre-review availability fix and external review handoff

Use `server.cjs` in this directory instead of the PQ-13/PQ-14 server entry point. Arguments, session format, interface, chain process and recovery workflow are unchanged. Existing research sessions do not need a state migration. No production deployment or private-transfer feature is introduced.

```sh
node research/pq-15/server.cjs /absolute/session-directory /absolute/chain-directory/chain.json
```

Append `--create` only when creating a fresh disposable session. The PQ-13 CLI and PQ-14 recovery tool still apply.

## Validate

From the repository root:

```sh
node research/pq-15/http-tests.cjs
node research/pq-15/integration.cjs
```

The first runner reproduces the original non-ASCII authorization-header crash using raw wire bytes, then checks rejection/survival with the corrected entry point. It stubs the workflow to isolate actual HTTP routing. The second repeats the full coordinator/recovery integration against the corrected entry point using real disposable SLH-DSA signatures and the local EVM.

`REVIEW-FINDINGS.md` explains the issue and open gates. `CLAUDE-REVIEW-PROMPT.txt` is the copy-ready external review request. No new Claude review has occurred; desktop-control tools and a Claude CLI were unavailable in this session. The existing independent engineering review remains the earlier PQ-01–PQ-03 review, not a cryptographic audit.

Delivered artifacts contain source and public test results only. Runtime credentials, private keys, encrypted sessions and raw signed journals are excluded.
