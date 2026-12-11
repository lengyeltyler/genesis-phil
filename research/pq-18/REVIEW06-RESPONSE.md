# Review 06 response — source authority and transition checks

Codex, December 11, 2026. Changes await independent review; this is not production certification.

## Verified baseline

All 38 entries in Claude's review-06 manifest matched before editing. Claude's review, hashes and Linux counts were preserved. Claude reported 205 reproduced checks; the new results below are separate macOS runs.

## R6-1: implemented within one cooperative source root

Added explicit `plan-authority.register` setup. It takes the plan-store lease and source recovery guard/service lock, checks public source metadata, and exclusively creates a private marker binding source-session ID, source path, store ID and store path. Existing, damaged or conflicting markers are never overwritten. The assembler checks this binding at open and around acquisition; both scans require it and fingerprint its exact bytes. Another store or a copied registered directory at a different path is refused.

This is not a global registry for cloned source sessions or machines. Generic assertion stores remain usable as experiments but cannot act as assemblers for a differently registered source. Only throwaway sources were registered in this work; no real source wallet was changed. Registration now introduces one explicit public-metadata write to the source root.

Interrupted registration is conservative but has no reviewed recovery path: torn markers and stale registration locks can block progress. Physical power loss, real reboot and actual process death during registration are untested. Existing plan-store crash tests do not cover that new setup action.

## R6-3: implemented in commit and staged recovery

A shared transition validator requires an unchanged full-history prefix, consecutive generation, correct previous hash and operation identity. Preparation preserves history length; consumption preserves the plan and appends exactly one attempt. The stage carries the full previous record, bound to the previous index/hash, allowing the same check even after the on-disk record was replaced.

Stage schema is now `Phil.PQ18.PlanTransaction.v2`, with a **128 KiB** cap for the two bounded records. Individual records remain 60 KiB, index 2 MiB, attempts 16. Older pending stage formats are refused and preserved; there is no automatic migration/removal. Quiescent v2 store records are unchanged.

## Fresh checks on macOS

| Suite | Passes |
|---|---:|
| Source authority | 13 |
| Assembler, actual acquisition | 29 |
| Assembler, test-only acquisition stand-ins | 14 |
| Offline evidence | 33 |
| Plan-store persistence | 54 |
| Process-crash recovery | 27 |

**170 checks passed in this change.** The unchanged observation/model suite contributes 60 earlier recorded checks, not rerun here: 230 recorded total. One fixture initially restored a deleted marker with default rather than private permissions; fixing the fixture restored the intended conditions and the full assembler suite passed on rerun.

New coverage includes second-store refusal, copied paths, registration under held locks, torn/symlink markers, marker identity/byte changes between scans, missing markers after open, invalid transition history, staged history loss at all three durable boundaries, and old-stage refusal. Real positive ready flow remains unsupported; the flow suite still uses isolated stand-ins.

## Remaining work

R6-2 is next: define a disconnected versioned journal retaining the last verified inclusion. Today's actual reorged journals lose that receipt and remain correctly refused. R6-4 state/observed/receipt consistency should be addressed with that format. F3, F4, F5, provider trust, exclusive custody, pending-pool observation, execution leases, power loss/reboot, account-wide dependency policy and F02-06 remain open. R6-5/6/7 are unchanged. No unlock optimization, signing, broadcasting or execution bridge was added.

See PLAN-AUTHORITY.md and PLAN-STORE.md for the precise scope and format limits.
