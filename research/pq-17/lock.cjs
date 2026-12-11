// PQ-17 owner-complete local lock protocol. Research prototype; see DESIGN.md.
//
// Supported model: ONE host, ONE OS user, cooperative processes started from PQ-17 entry
// points, session directories on a local filesystem (Linux: ext2/3/4, xfs, btrfs, tmpfs,
// zfs, f2fs; macOS: apfs/hfs mounted "local") outside known sync roots. Anything else is
// refused, not "best effort". The macOS adapter has NOT been executed by the author.
//
// Invariants:
//  I1  A lock name never exists without a complete, schema-valid owner record
//      (owner written+fsynced to a private temp file, then link()ed to the lock name).
//  I2  Liveness is decided only from host identity + boot identity + PID namespace +
//      PID + process start time. Never from elapsed time; never from a bare PID lookup.
//  I3  Unknown, malformed, legacy, foreign or unverifiable owners are refused. Nothing
//      here deletes a lock it did not create; stale locks are only MOVED into evidence by
//      recovery, under the recovery guard, after an exact-bytes re-check.
//  I4  Release removes a lock only after re-reading it and matching this holder's
//      128-bit instance id. A mismatch leaves the file in place and throws.
'use strict';
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto'), os = require('node:os');
const { execFileSync } = require('node:child_process');

const SCHEMA = 'Phil.PQ17.LockOwner.v1', MARK_SCHEMA = 'Phil.PQ17.TakeoverMarker.v1';
const STALE = new Set(['stale-exited', 'stale-pid-reused', 'stale-previous-boot']);
const LINUX_LOCAL = new Set(['ext2', 'ext3', 'ext4', 'xfs', 'btrfs', 'tmpfs', 'zfs', 'f2fs']);
const OWNER_KEYS = ['bootId', 'createdAt', 'hostId', 'instance', 'lock', 'pid', 'pidNamespace', 'platform', 'processStart', 'purpose', 'schema'];
const sha = b => crypto.createHash('sha256').update(b).digest('hex');

// Test-only deterministic lifecycle hooks (names below). Empty in normal use.
const hooks = Object.create(null);
function hook(name, ctx) { const h = hooks[name]; if (h) h(ctx); }

function fail(code, message, extra) { const e = new Error(message); e.code = code; Object.assign(e, extra || {}); return e; }

// ---------------------------------------------------------------- platform adapters
function unescapeMount(s) { return s.replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8))); }
function within(real, mp) { return real === mp || real.startsWith(mp === '/' ? '/' : mp + '/'); }

function linuxAdapter() {
  const readTrim = f => fs.readFileSync(f, 'utf8').trim();
  return {
    platform: 'linux',
    hostId() {
      for (const f of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
        try { const v = readTrim(f); if (/^[0-9a-f]{32}$/.test(v)) return 'linux-machine-id:' + v; } catch {}
      }
      throw fail('EIDENTITY', 'host identity unavailable (no machine-id)');
    },
    bootId() { const v = readTrim('/proc/sys/kernel/random/boot_id'); if (!/^[0-9a-f-]{36}$/.test(v)) throw fail('EIDENTITY', 'boot identity unavailable'); return v; },
    pidNamespace() { return fs.readlinkSync('/proc/self/ns/pid'); },
    // Start time in clock ticks since boot (field 22 of /proc/<pid>/stat). null = no such process.
    processStart(pid) {
      let s; try { s = fs.readFileSync('/proc/' + pid + '/stat', 'utf8'); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ESRCH') return null; throw e; }
      const f = s.slice(s.lastIndexOf(')') + 2).split(' '), ticks = f[19];
      if (!/^[0-9]+$/.test(ticks || '')) throw fail('EIDENTITY', 'process start unreadable');
      return 'ticks:' + ticks;
    },
    fsInfo(dir) {
      const real = fs.realpathSync(dir); let best = null;
      for (const line of fs.readFileSync('/proc/self/mountinfo', 'utf8').split('\n')) {
        if (!line) continue; const [pre, post] = line.split(' - '); if (!post) continue;
        const mp = unescapeMount(pre.split(' ')[4]), type = post.split(' ')[0];
        if (within(real, mp) && (!best || mp.length >= best.mountPoint.length)) best = { mountPoint: mp, type };
      }
      if (!best) throw fail('EPLACEMENT', 'mount point unknown for ' + real);
      return { ...best, local: LINUX_LOCAL.has(best.type) };
    }
  };
}

// NOT EXECUTED BY THE AUTHOR. Uses only read-only system commands with a fixed PATH/locale.
function darwinAdapter() {
  const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', env: { PATH: '/usr/bin:/bin:/usr/sbin:/sbin', LC_ALL: 'C', TZ: 'UTC' }, stdio: ['ignore', 'pipe', 'pipe'], timeout: 10000 });
  return {
    platform: 'darwin',
    hostId() { const m = /"IOPlatformUUID" = "([0-9A-F-]{36})"/.exec(run('/usr/sbin/ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice'])); if (!m) throw fail('EIDENTITY', 'host identity unavailable'); return 'darwin-platform-uuid:' + m[1]; },
    bootId() { const v = run('/usr/sbin/sysctl', ['-n', 'kern.bootsessionuuid']).trim(); if (!/^[0-9A-F-]{36}$/i.test(v)) throw fail('EIDENTITY', 'boot identity unavailable'); return v.toUpperCase(); },
    pidNamespace() { return 'none'; },
    processStart(pid) {
      let out; try { out = run('/bin/ps', ['-o', 'lstart=', '-p', String(pid)]); }
      catch (e) { if (e.status === 1 && !String(e.stdout || '').trim()) return null; throw e; }
      const v = out.trim(); return v ? 'lstart:' + v : null;   // 1-second resolution (documented)
    },
    fsInfo(dir) {
      const real = fs.realpathSync(dir); let best = null;
      for (const line of run('/sbin/mount', []).split('\n')) {
        const m = /^.* on (.*) \(([^,)]+)((?:, [^)]*)?)\)$/.exec(line); if (!m) continue;
        if (within(real, m[1]) && (!best || m[1].length >= best.mountPoint.length)) best = { mountPoint: m[1], type: m[2], flags: m[3] };
      }
      if (!best) throw fail('EPLACEMENT', 'mount point unknown for ' + real);
      return { mountPoint: best.mountPoint, type: best.type, local: ['apfs', 'hfs'].includes(best.type) && /(^|, )local(,|$)/.test(best.flags.replace(/^, /, '')) };
    }
  };
}

let adapterOverride = null, adapterCache = null, selfCache = null;
function adapter() {
  if (adapterOverride) return adapterOverride;
  if (!adapterCache) {
    if (process.platform === 'linux') adapterCache = linuxAdapter();
    else if (process.platform === 'darwin') adapterCache = darwinAdapter();
    else throw fail('EPLATFORM', 'unsupported platform for PQ-17 locks: ' + process.platform);
  }
  return adapterCache;
}
// Identity of THIS process instance, with a self-test: our own start time must be readable and stable.
function self() {
  if (selfCache) return selfCache;
  const a = adapter(), start1 = a.processStart(process.pid), start2 = a.processStart(process.pid);
  if (!start1 || start1 !== start2) throw fail('EIDENTITY', 'cannot establish a stable start time for this process');
  selfCache = { platform: a.platform, hostId: a.hostId(), bootId: a.bootId(), pidNamespace: a.pidNamespace(), pid: process.pid, processStart: start1 };
  return selfCache;
}

// ---------------------------------------------------------------- placement policy
const placementCache = new Map();
function syncRootsDarwin() {
  const h = fs.realpathSync(os.homedir());
  return ['Library/Mobile Documents', 'Library/CloudStorage', 'Documents', 'Desktop'].map(p => path.join(h, p));
}
function placement(dir) {
  const real = fs.realpathSync(dir), info = adapter().fsInfo(real);
  const syncRoot = adapter().platform === 'darwin' ? syncRootsDarwin().find(r => within(real, r)) : undefined;
  return { dir: real, ...info, syncRoot: syncRoot || null, supported: info.local && !syncRoot };
}
function requirePlacement(dir) {
  const real = fs.realpathSync(dir); if (placementCache.has(real)) return placementCache.get(real);
  const p = placement(real);
  if (!p.supported) throw fail('EPLACEMENT', p.syncRoot ? 'session is inside a synced folder (' + p.syncRoot + '); use a local, unsynced directory'
    : 'unsupported filesystem for locks: ' + p.type + ' at ' + p.mountPoint + '; shared/network/FUSE filesystems are not supported', { placement: p });
  placementCache.set(real, p); return p;
}

// ---------------------------------------------------------------- owner records
function validOwner(o) {
  return o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).sort().join(',') === OWNER_KEYS.join(',') &&
    o.schema === SCHEMA && typeof o.purpose === 'string' && typeof o.lock === 'string' && /^[0-9a-f]{32}$/.test(o.instance) &&
    (o.platform === 'linux' || o.platform === 'darwin') && typeof o.hostId === 'string' && o.hostId.length > 0 &&
    typeof o.bootId === 'string' && o.bootId.length > 0 && typeof o.pidNamespace === 'string' && Number.isSafeInteger(o.pid) && o.pid > 0 &&
    typeof o.processStart === 'string' && o.processStart.length > 0 && typeof o.createdAt === 'string';
}
// Liveness classification of an owner record's bytes. Conservative outcomes are final.
function classifyBytes(bytes) {
  const out = (status, reason, owner) => ({ status, reason, owner: owner ? { purpose: owner.purpose, pid: owner.pid, hostId: owner.hostId, bootId: owner.bootId, instance: owner.instance } : null });
  if (bytes.length === 0) return out('legacy', 'empty lock (pre-PQ-17 publication)');
  let o; try { o = JSON.parse(bytes.toString('utf8')); } catch { return out('unknown', 'unparseable owner record'); }
  if (typeof o === 'number' || (o && typeof o === 'object' && o.schema === undefined && 'pid' in o)) return out('legacy', 'pre-PQ-17 owner format');
  if (!validOwner(o)) return out('unknown', 'malformed or unrecognised owner record');
  let me; try { me = self(); } catch (e) { return out('unknown', 'local identity unavailable: ' + e.message, o); }
  if (o.platform !== me.platform || o.hostId !== me.hostId) return out('foreign', 'different host identity', o);
  if (o.bootId !== me.bootId) return out('stale-previous-boot', 'same host, earlier boot session', o);
  if (o.pidNamespace !== me.pidNamespace) return out('foreign', 'different PID namespace on this host', o);
  let start; try { start = adapter().processStart(o.pid); } catch (e) { return out('unknown', 'process lookup failed: ' + e.message, o); }
  if (start === null) return out('stale-exited', 'no process with this PID in the current boot', o);
  if (start !== o.processStart) return out('stale-pid-reused', 'PID belongs to a different process instance', o);
  return out('active', 'owning process instance is running', o);
}
function readNoFollow(file) {
  let st; try { st = fs.lstatSync(file); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  if (!st.isFile() || st.isSymbolicLink() || st.size > 64 * 1024) throw fail('ELOCKFILE', 'lock path is not a small regular file: ' + file);
  try { return fs.readFileSync(file); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }   // released between lstat and read
}
function classify(lockPath) { const b = readNoFollow(lockPath); if (b === null) return null; return { ...classifyBytes(b), hash: sha(b) }; }
const isStale = status => STALE.has(status);

function fsyncDir(dir) { const fd = fs.openSync(dir, 'r'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); } }

// Publish `bytes` at `target` atomically and exclusively (I1). Returns false if target exists.
function publishExclusive(target, bytes, tag) {
  const tmp = target + '.owner-' + tag; let fd;
  try {
    fd = fs.openSync(tmp, 'wx', 0o600); fs.writeFileSync(fd, bytes); fs.fsyncSync(fd); fs.closeSync(fd); fd = undefined;
    hook('afterOwnerWritten', { target, tmp });
    try { fs.linkSync(tmp, target); } catch (e) { if (e.code === 'EEXIST') return false; throw e; }
    hook('afterPublish', { target, tmp });
    fsyncDir(path.dirname(target));
    return true;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
    try { fs.unlinkSync(tmp); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  }
}

// ---------------------------------------------------------------- acquire / release
function acquire(lockPath, purpose) {
  requirePlacement(path.dirname(lockPath));
  const me = self(), instance = crypto.randomBytes(16).toString('hex');
  const owner = { schema: SCHEMA, purpose: String(purpose), lock: path.basename(lockPath), instance, platform: me.platform, hostId: me.hostId, bootId: me.bootId, pidNamespace: me.pidNamespace, pid: me.pid, processStart: me.processStart, createdAt: new Date().toISOString() };
  const bytes = Buffer.from(JSON.stringify(owner));
  if (!publishExclusive(lockPath, bytes, instance)) {
    const c = classify(lockPath);
    throw fail('ELOCKED', 'lock held: ' + path.basename(lockPath) + (c ? ' (' + c.status + ': ' + c.reason + ')' : ''), { lock: lockPath, holder: c });
  }
  hook('afterAcquire', { lockPath });
  return { path: lockPath, instance, hash: sha(bytes), released: false };
}
function holds(h) { const b = readNoFollow(h.path); if (b === null) return false; try { return JSON.parse(b.toString('utf8')).instance === h.instance; } catch { return false; } }
function assertHeld(h) { if (h.released || !holds(h)) throw fail('ELOCKLOST', 'lock ownership lost or changed: ' + path.basename(h.path) + '; state preserved for review'); }
function release(h) {
  if (h.released) throw fail('ELOCKLOST', 'double release');
  assertHeld(h);                                 // I4: exact instance re-check before mutation
  hook('beforeUnlink', { lockPath: h.path });
  fs.unlinkSync(h.path); fsyncDir(path.dirname(h.path)); h.released = true;
}
async function withLock(lockPath, purpose, fn) {
  const h = acquire(lockPath, purpose); let ok = false, result;
  try { result = await fn(h); ok = true; }
  finally {
    try { release(h); }
    catch (e) { if (ok) throw e; const wrapped = fail('ELOCKLOST', 'operation failed and lock ownership could not be confirmed at release'); wrapped.cause = e; throw wrapped; }
  }
  return result;
}

// ---------------------------------------------------------------- recovery helpers
// Move a reviewed stale lock into evidence. CALLER MUST HOLD THE RECOVERY GUARD, which
// serialises all breakers; owners never delete other holders' locks (I3/I4).
function moveReviewedStale(lockPath, expectedHash, destination) {
  const b = readNoFollow(lockPath);
  if (b === null) throw fail('ELOCKCHANGED', 'lock vanished since review: ' + lockPath);
  if (sha(b) !== expectedHash) throw fail('ELOCKCHANGED', 'lock bytes changed since review: ' + lockPath);
  const c = classifyBytes(b); if (!isStale(c.status)) throw fail('ELOCKACTIVE', 'owner no longer proven stopped (' + c.status + '): ' + lockPath);
  hook('beforeMove', { lockPath, destination });
  fs.renameSync(lockPath, destination);
  fsyncDir(path.dirname(lockPath)); fsyncDir(path.dirname(destination));
  hook('afterMove', { lockPath, destination });
  if (sha(fs.readFileSync(destination)) !== expectedHash) throw fail('EEXCLUSIVITY', 'moved lock did not match reviewed instance; evidence retained at ' + destination);
}

// Taking over a stale recovery guard cannot rely on the guard itself, so takeovers are
// serialised by exclusive, owner-complete markers keyed by the exact stale object's bytes.
// A marker left by a dead taker is itself superseded by a marker keyed by THAT marker
// (bounded chain), so an interrupted takeover is resumable and two live takers cannot both win.
function takeoverStaleGuard(guardPath, expectedHash, markerDir, evidenceDir, maxDepth = 8) {
  fs.mkdirSync(markerDir, { recursive: true, mode: 0o700 });
  const b = readNoFollow(guardPath);
  if (b === null) throw fail('ELOCKCHANGED', 'guard vanished since review');
  if (sha(b) !== expectedHash) throw fail('ELOCKCHANGED', 'guard changed since review');
  const c = classifyBytes(b); if (!isStale(c.status)) throw fail('ELOCKACTIVE', 'guard owner not proven stopped (' + c.status + ')');
  const me = self();
  let key = expectedHash, depth = 0;
  for (;;) {
    const marker = path.join(markerDir, 'takeover-' + key);
    const body = Buffer.from(JSON.stringify({ schema: MARK_SCHEMA, target: path.basename(guardPath), key, owner: { schema: SCHEMA, purpose: 'guard-takeover', lock: 'takeover-' + key, instance: crypto.randomBytes(16).toString('hex'), platform: me.platform, hostId: me.hostId, bootId: me.bootId, pidNamespace: me.pidNamespace, pid: me.pid, processStart: me.processStart, createdAt: new Date().toISOString() } }));
    if (publishExclusive(marker, body, crypto.randomBytes(8).toString('hex'))) break;
    // Someone already claimed this exact object. Only proceed if that claimant is proven dead.
    const prev = readNoFollow(marker); let prevOwner;
    try { prevOwner = JSON.parse(prev.toString('utf8')).owner; } catch { throw fail('ELOCKED', 'takeover marker unreadable: ' + marker); }
    const pc = classifyBytes(Buffer.from(JSON.stringify(prevOwner)));
    if (!isStale(pc.status)) throw fail('ELOCKED', 'another takeover is in progress or unverifiable (' + pc.status + ')');
    if (++depth > maxDepth) throw fail('ELOCKED', 'takeover chain too deep; manual review required');
    key = sha(prev);
  }
  hook('afterTakeoverMarker', { guardPath });
  const dest = path.join(evidenceDir, 'recovery.guard.' + expectedHash.slice(0, 16));
  fs.mkdirSync(evidenceDir, { recursive: true, mode: 0o700 });
  if (fs.existsSync(guardPath)) { moveReviewedStale(guardPath, expectedHash, dest); return { dest, moved: true }; }
  // Resumed after the guard was already moved by a (now dead) taker: nothing left to move.
  if (!fs.existsSync(dest) || sha(fs.readFileSync(dest)) !== expectedHash) throw fail('ELOCKCHANGED', 'guard missing and no matching evidence');
  return { dest, moved: false };
}

// Stray owner temp files (crash between temp write and unlink). They are not locks.
function strayOwnerTemps(dir) {
  try { return fs.readdirSync(dir).filter(n => /\.owner-[0-9a-f]{16,32}$/.test(n)); } catch (e) { if (e.code === 'ENOENT') return []; throw e; }
}
function issueCode(status) {
  return { active: 'LOCK_OWNER_ACTIVE', foreign: 'LOCK_OWNER_FOREIGN', legacy: 'LOCK_OWNER_LEGACY', unknown: 'LOCK_OWNER_UNKNOWN' }[status] || 'LOCK_OWNER_UNKNOWN';
}

module.exports = {
  SCHEMA, acquire, release, withLock, assertHeld, holds, classify, classifyBytes, isStale, requirePlacement, placement,
  moveReviewedStale, takeoverStaleGuard, strayOwnerTemps, issueCode, self, sha,
  _test: { hooks, setAdapter(a) { adapterOverride = a; selfCache = null; placementCache.clear(); }, resetCaches() { selfCache = null; placementCache.clear(); }, adapter, linuxAdapter, darwinAdapter, validOwner }
};
