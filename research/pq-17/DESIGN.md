# PQ-17 design decision: lock ownership and interrupted recovery

Author: Claude, December 10, 2026. This is a research prototype for a local lab wallet, not a production design. No signature, contract, storage-format or authorization change is made.

## Decision (short)

1. **Support exactly one model:** one host, one OS user, cooperative processes started from PQ-17 entry points, and session directories on a **local** filesystem outside known sync roots. Everything else is refused at lock acquisition: shared, network, FUSE and synced folders, cross-host recovery, and containers that share a session directory.
2. **Never publish a lock without a complete owner record.** The owner record is written and fsynced to a private temp file, then `link()`ed to the lock name (atomic, fails if the name exists), then the directory is fsynced. Lock names are unchanged, so PQ-16 and PQ-17 entry points still exclude each other by existence.
3. **Decide liveness from process-instance identity only:** platform, host id, boot id, PID namespace, PID and process start time. Never use elapsed time or a bare PID lookup.
4. **Conservative outcomes are final.** Owners that are `active`, `foreign`, `legacy`, malformed or unverifiable are refused and preserved, and recovery offers no path around that.
5. **Recovery only moves files.** It moves locks proven stale into `recovery-evidence/`, under the recovery guard, after typed confirmation of an exact-hash plan, re-checking each lock's bytes and liveness immediately before the move. It never signs, broadcasts, deletes, repairs or reconstructs.
6. **A guard left by a dead recovery or service start** is taken over through exclusive, owner-complete markers keyed by the exact stale bytes, so an interrupted takeover can be resumed and two live takers cannot both win.

I considered OS advisory locks (`flock`, macOS `O_EXLOCK`), which give automatic crash release. Node 22 has no `flock`. Using `O_EXLOCK` means passing a raw, platform-specific `open()` flag, which Linux would silently ignore, and a helper process would add its own failure modes. Those locks also give no cross-host safety on synced folders and record no owner for review. The identity design can be tested on both platforms with read-only system queries, so it was chosen. Crash release is replaced by *proven-stale* classification plus confirmed quarantine.

## Supported filesystem and process model

| Item | Supported | Refused |
|---|---|---|
| Linux filesystem (from `/proc/self/mountinfo`, longest mount prefix) | ext2/3/4, xfs, btrfs, tmpfs, zfs, f2fs | everything else, including `fuse`, `overlay`, `nfs`, `cifs` and `9p` |
| macOS filesystem (from `/sbin/mount`) | apfs/hfs with the `local` flag | everything else |
| macOS paths | — | anything under `~/Library/Mobile Documents`, `~/Library/CloudStorage`, `~/Documents` or `~/Desktop` (iCloud "Desktop & Documents" makes the latter two synced; this is a conservative path rule, not detection) |
| Processes | the same user, the same host, the same PID namespace, PQ-17 entry points | foreign host or namespace; any pre-PQ-17 owner format |
| Hostile same-user process | **out of scope.** It can forge owner records, read tokens and replace code. Locks are a cooperation protocol (see review 02 §2). | — |

## Owner record (`Phil.PQ17.LockOwner.v1`)

Exact keys: `schema, purpose, lock, instance (128-bit random), platform, hostId, bootId, pidNamespace, pid, processStart, createdAt`. Any other key set is `unknown`. `createdAt` is informational only and is never used for liveness.

| Identity source | Linux | macOS (**not executed by the author**) |
|---|---|---|
| hostId | `/etc/machine-id` (or `/var/lib/dbus/machine-id`) | `IOPlatformUUID` from `ioreg` |
| bootId | `/proc/sys/kernel/random/boot_id` | `sysctl kern.bootsessionuuid` |
| pidNamespace | `/proc/self/ns/pid` link target | `none` |
| processStart | field 22 of `/proc/<pid>/stat` (clock ticks) | `ps -o lstart= -p <pid>` (1-second resolution) |

A process refuses to lock at all unless it can read its own identity and its own start time twice with the same result (a self-test).

## Classification

| Condition | Status | Outcome |
|---|---|---|
| empty file, bare number, `{pid,…}` without schema | `legacy` | refuse |
| unparseable, wrong schema, wrong key set | `unknown` | refuse |
| local identity unreadable, or process lookup error | `unknown` | refuse |
| different platform or host id | `foreign` | refuse |
| same host, different boot id | `stale-previous-boot` | may be moved after confirmation |
| same boot, different PID namespace | `foreign` | refuse |
| no such PID in this boot | `stale-exited` | may be moved after confirmation |
| PID present with a different start time | `stale-pid-reused` | may be moved after confirmation |
| PID present with the same start time | `active` | refuse |

Edge cases, all failing in the safe direction:
- A Linux zombie owner stays `active` until reaped.
- On macOS, a PID reused within the same second as the original start stays `active`.
- Cloned VMs sharing a machine id and boot id are indistinguishable. That case is outside the supported model.

## Invariants and how they are enforced

| ID | Invariant | Enforcement |
|---|---|---|
| I1 | A lock name never exists without a complete, schema-valid owner record | Owner record goes to a temp file first, then `link()`; temp files are only ever cleaned up by their own creator |
| I2 | Liveness comes only from identity | `classifyBytes`; no clock comparison anywhere |
| I3 | No code deletes another holder's lock | Release removes only its own instance (I4). Recovery only *renames* proven-stale locks into evidence while holding the guard, re-checking exact bytes and liveness at the moment of the move |
| I4 | Release establishes ownership before mutating | Re-reads the lock and compares the 128-bit instance; on mismatch it throws and leaves the file in place |
| I5 | Breakers are serialised | All lock breaking happens under the recovery guard. Guard takeover uses exclusive markers keyed by the stale bytes (and by a stale marker's bytes when resuming), with a bounded chain |

## Lock inventory covered (including imported modules)

| Lock | Previously | PQ-17 |
|---|---|---|
| `service.lock` | `pq-16/recovery.cjs` `acquireService`: open, then write | `recovery.cjs` → `lock.cjs`; release no longer needs the guard |
| `recovery.guard` | `guarded()`: open, then write | `lock.cjs`, plus confirmed takeover |
| `signers/state/<slot>.json.lock` | `pq-16/signer.cjs` `locked()`: open, then write PID | `signer.cjs` → `L.withLock` |
| `journal/<id>.json.lock` | `pq-11/journal.cjs` `write()`: **never wrote an owner** | `journal.cjs` → `L.acquire`/`L.release` |
| `journal/<id>.json.action-lock` | `pq-11/journal.cjs` `action()`: open, then write | `journal.cjs` → `L.withLock` |
| owner temp `*.owner-<hex>` (new) | — | reported by recovery and moved with the plan if stale |

The derived copies differ from their sources only by the rules in `derive.cjs`, which `node research/pq-17/derive.cjs` verifies.

## Interrupted recovery

| Interruption point | Resulting state | Resolution |
|---|---|---|
| inside `acquireService` | complete guard and complete `service.lock`, both proven stale | `recover.cjs`: confirm `TAKEOVER <hash>`, then the normal plan |
| during `quarantine`, between moves | `manifest.json` without `complete.json`; stale guard | takeover, fresh plan, quarantine of the rest |
| during guard takeover, after the marker | marker owned by a dead taker; guard still present | resumed via a chained marker |
| after the takeover moved the guard | guard absent; evidence present | none needed |

Repeated recovery is a no-op. Stale plan ids, wrong confirmations and any byte change since review are refused.
