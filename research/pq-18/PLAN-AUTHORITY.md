# Disconnected source-to-plan-store authority

Implemented for review 06 findings R6-1 and R6-3, December 11, 2026. Independent review pending. No transaction execution.

## Explicit registration

`plan-authority.register({directory,binding,storeDirectory})` is a separate setup action. It opens the plan store exclusively, checks its source-session ID, then holds the source recovery guard and service lock while checking the full public source metadata. It exclusively creates the private `pq18-plan-authority.json`, fsyncs the file and its directory, and releases the locks.

The marker binds schema `Phil.PQ18.PlanAuthority.v1`, source session ID, source directory, store directory and store ID. Directories must be distinct, non-nested, private, locally supported paths without symlink components. Path binding refuses a copied registered store or source opened at a different path. The marker is bounded at 4 KiB. There is no overwrite, adoption, re-registration, automatic creation during read/open, rotation, reset or migration API.

An already existing marker, including a torn marker, blocks registration and is preserved. Failed writes may leave a complete or partial marker; callers must not assume failure means nothing was written. Registration interrupted while holding source locks also fails closed. No reviewed recovery for the new `pq18-plan-registration` lock purpose or torn authority marker is implemented. Physical power loss, real reboot and actual process death during registration have not been tested. Existing plan-store process-crash tests do not establish registration durability.

Only disposable fixtures were registered in this change. No real Phil source was registered or migrated. This new setup action writes public metadata to the source root; subsequent scanning remains read-only except for temporary cooperative locks. It reads no key vault.

## Enforcement

The assembler requires a valid marker at open and before/after its two-scan acquisition round. It derives the expected store ID from its held store handle and uses its actual store directory. Both scans receive that expected authority, validate the marker while holding source guard/service locks, include its exact file fingerprint and recheck it before returning. Changing marker bytes between scans invalidates the fingerprint, even if the parsed identity is unchanged. Changing its identity or removing it refuses the round.

Ordinary offline evidence queries without an expected authority remain available for unregistered legacy fixtures; they confer no plan authority. If a marker is present, these queries also validate it and fingerprint it. Every assembler query supplies required authority, so a missing marker never falls back to legacy inspection.

Other generic plan stores may be created as standalone persistence experiments, but cannot open an assembler against an already registered source. Their records are not source-authoritative permissions.

## Scope limits

This is one authoritative store per canonical cooperative source root. It is not a global registry across cloned sessions or machines. An unregistered source cloned before registration can still diverge; exclusive source custody remains an assumption. Whole-directory rollback, marker deletion by hostile same-user code, A-to-B-to-A changes between scans and source changes after scan release are not prevented. There is no source execution lease.

Pending-pool state remains unknown; the actual assembler cannot create or consume a ready plan. All ready-flow tests use explicitly replaced test-only acquisition dependencies. Old source journals lose receipts on reorg, so those real reorg cases remain blocked pending a separately versioned inclusion-retention design (R6-2). R6-4, R6-5/6/7 and earlier F3/F4/F5 remain open. Exhausted attempt history is not a reason to create a replacement authoritative store.

## Transition consistency

R6-3 is addressed by a shared old/new validator in both commit and staged recovery. The stage now carries the full old record, bound to the prior index/hash, so validation also works after record replacement. It enforces an unchanged history prefix, exact growth rules and consecutive generations. See PLAN-STORE.md for the new 128 KiB stage bound and older-stage refusal.
