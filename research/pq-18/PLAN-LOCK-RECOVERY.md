# Plan-store process-crash and lock recovery

Implemented by Codex, December 10, 2026. Applies only to the disconnected `Phil.PQ18.Session.v1` / `disconnected-plan-store` format. No source-wallet migration, execution, signing, RPC or transaction submission is added. This is not a professional audit or power-loss claim.

## Separate lock recovery from staged-data recovery

`plan-lock-recovery.cjs` handles only owner-complete cooperative lock files. It requires private, current-user-owned canonical paths on a supported local filesystem. It validates the exact plan-store metadata shape before touching locks; old wallet formats are refused.

Recognized locks are `service.lock`, `plan.action-lock`, `plan.lock`, `recovery.guard` and their complete owner-temp artifacts. Each owner must identify the expected filename and purpose. Existing PQ-17 identity classification checks host, boot, PID namespace and process start identity. Active, foreign, malformed, legacy and unrecognized owners are refused and left in place. No timeout or age threshold makes a lock stale.

Clearing locks does not validate or repair transaction staging. After lock quarantine, reopen a new store session and separately call the existing staged-transaction review/recovery API. Old ready plans remain bound to the stopped store instance and cannot be consumed in the new one. Recovered consumed plans remain consumed. Torn or inconsistent stage data still blocks use.

## API and confirmations

1. `reviewGuard(directory)` inspects a present recovery guard. If it is recognized and proven stale, it returns a review ID binding the store ID, exact guard bytes and current data fingerprint. If there is no guard, proceed to lock review.
2. `takeOverGuard(directory, {reviewId, confirmation})` requires `TAKEOVER-PLAN-GUARD <reviewId>`. It re-reviews and uses PQ-17's bounded exclusive marker protocol to move the stale guard into evidence. A dead marker owner can be superseded by the next marker in the bounded chain. It does not also clear the service or writer locks.
3. `reviewLocks(directory)` acquires its own recovery guard and identifies recognized stopped-owner locks. It refuses to inspect a live service's changing record set. The review includes lock hashes/statuses and a fingerprint of metadata, index, canonical record files and any staged data. The guard is released before returning, so the result is a review snapshot only.
4. `quarantine(directory, {reviewId, confirmation})` requires `QUARANTINE-PLAN-LOCKS <reviewId>`. Under a fresh guard, it recomputes the review, verifies exact identity, writes a manifest and moves each still-stale lock into a new evidence directory. The service lock moves last. It rechecks the data fingerprint and writes a completion record. It does not delete or regenerate wallet/plan data.

Each mutation needs the exact reviewed ID. Wrong confirmation, changed lock bytes, changed data or a newly active owner requires refusal and a new review. If quarantine is interrupted, its manifest/moved locks remain; review/take over the new stale recovery guard, then review the remaining locks afresh. The incomplete event is retained rather than hidden or declared complete.

These library APIs are not exposed through a CLI/server or automatic startup behavior. Test confirmations are supplied only for disposable test stores.

## Evidence and capacity

Evidence lives under owner-private `recovery-evidence/`. Lock events retain a manifest, exact moved bytes and a completion record when successful. Guard takeovers retain exclusive markers and the moved guard bytes. Normal store inventory now recognizes this private directory; old wallet recovery must never be used on it.

Archive limits: 256 regular files, 16 MiB total regular-file bytes, 64 KiB per file, at most 256 subdirectories, bounded depth, and capacity reserved before a new event or marker sequence. The root scan is limited to 32 entries and 16 lock/owner-temp candidates. Existing plan record/index/stage file bounds continue to apply. Exceeding a quota refuses recovery without deleting old evidence. Archival/export and automatic quota reclamation are not implemented.

The protocol assumes one host/user and cooperating processes. Same-user hostile code, shared filesystems, cloned identity, coherent data rollback and physical-storage guarantees remain outside these checks.

## Executed validation

```sh
node research/pq-18/plan-crash-tests.cjs
node research/pq-18/plan-tests.cjs
```

**21 process-crash/recovery checks pass** on macOS arm64, Node v22.14.0. A child process actually exits during prepare and consume after durable stage, record and index boundaries. Another real child is refused while live, then killed with SIGKILL and recovered after its exit is observed. Other actual child exits interrupt startup guard creation, service-lock publication, guard takeover after its marker, and quarantine after moving one lock.

The suite verifies exact data-byte preservation through lock recovery, separate staged recovery, invalidation of old ready plans, continued consumed status, retained evidence, repeat-review refusal and changed-data rejection. Foreign/malformed/legacy/unrecognized-owner cases are synthetic refusal fixtures. Symlinked archives, full archive quota, torn transaction staging and wrong session formats are refused.

The **38 plan-store regression checks also pass** after this change. Results are `results/plan-crash-tests.json` and `results/plan-tests.json`. Test stores are disposable and removed at completion. None of these tests simulates or establishes physical power-loss behavior, real reboot, arbitrary torn-write recovery or production readiness.

## Next gate

Independent review of the complete PQ-18 observation/evidence/persistence/recovery boundary should precede an execution bridge. Missing live pending-relay policy, signer-side ancestry enforcement, complete authorization verification, fresh action gating and physical validation remain separate work. Unlock optimization stays deferred.
