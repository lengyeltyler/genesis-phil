# Claude review 05 intake — bounded attempt preservation

Codex response, December 10, 2026 (America/Chicago).

## Verified baseline

Before edits, all 22 entries in Claude's `pq18-reviewed.sha256` matched, including 17 code modules. Claude's original REVIEW.md and manifest were preserved. Claude reports 152 Linux checks; Codex does not represent that independent report as a fresh local rerun. Changes below have not yet been reviewed by Claude.

## Implemented: F2

The new `Phil.PQ18.Session.v2` / `Phil.PQ18.PlanRecord.v2` format preserves every consumed plan's full plan body and no-execution attempt in a bounded `attempts` array. Replacement copies prior entries unchanged; consumption appends once. This preserves the original context as well as the attempt. Superseded unconsumed plans are not an audit history.

The limit is 16 attempts per operation and 60 KiB per record. Preparation reserves space for a future attempt. Capacity refusal happens before a staged write and does not evict evidence. Existing v1 stores are refused; there is no migration or automatic clearing. Lock recovery now requires the v2 marker too. Source wallet formats and signing/broadcast modules were not changed.

This addresses F2 within the disconnected persistence scope, pending independent review. It does not create durable evidence of broadcasts: none occur. Whole-directory rollback and malicious local file replacement remain outside the guarantee.

## Validation

- **47/47 plan-store checks passed** on macOS: 38 existing checks plus 9 new checks for retained full-context history, reopen, quota refusal, v1 refusal and six staged interruption/recovery combinations.
- **27/27 actual process-crash checks passed** on macOS: 21 existing checks plus six earlier-history cases across prepare/consume and all three durable boundaries. Existing SIGKILL and interrupted lock-recovery cases also pass.
- **74 checks rerun in this change.** The unchanged observation/model (60) and offline evidence (33) suites retain their earlier results; they were not rerun here. Recorded suite counts total 167, not 167 freshly run checks.
- Fixtures contain only disposable public plan metadata. No RPC, source-wallet secrets, signing or broadcasting was used. Real reboot and physical power loss remain untested.

## Still open: F1 and other findings

F1 is **not fixed**: the generic store still accepts caller-asserted action/context. `PLAN-ASSEMBLER-DESIGN.md` specifies the next read-only derivation boundary and its acceptance tests. Current authenticated summaries lack sufficient selected-operation fields, while the collector reports pending relay state as unknown. Do not turn those unknowns into a retry-ready plan. The assembler must acquire scoped evidence internally and repeat collection and decision at consumption, rather than merely compare caller-provided hashes.

F6's sole-store / record-before-sign assumption is now explicit in REORG-DESIGN. Pair-level evidence tests remain pending; documentation does not prove exclusive custody. F3 torn-stage availability, F4 head-behind classification, F5 exact revocation retry and other informational findings remain open. F02-06 remains open, and unlock optimization stays deferred.

Next: implement the scoped disconnected assembler, preserving blocked outcomes until all required evidence exists; request independent review before any connection. This update does not certify production readiness.
