// PQ-17 lock protocol tests. Disposable temp directories only; no wallet keys or network.
// Each check is labelled "observed" (real processes/filesystem behaviour on this host) or
// "simulated" (owner records crafted to represent conditions we cannot create here).
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const assert = require('node:assert/strict'), { spawn, spawnSync } = require('node:child_process');
const L = require('./lock.cjs'), LOCK = path.join(__dirname, 'lock.cjs');
const checks = [], log = (id, kind, detail) => { checks.push({ id, kind, detail }); console.log('PASS ' + id + ' [' + kind + ']' + (detail ? ' ' + JSON.stringify(detail) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const owner = (over = {}) => { const me = L.self(); return { schema: L.SCHEMA, purpose: 'test', lock: 'x.lock', instance: crypto.randomBytes(16).toString('hex'), platform: me.platform, hostId: me.hostId, bootId: me.bootId, pidNamespace: me.pidNamespace, pid: me.pid, processStart: me.processStart, createdAt: new Date().toISOString(), ...over }; };
const writeOwner = (file, o) => fs.writeFileSync(file, typeof o === 'string' ? o : JSON.stringify(o), { mode: 0o600 });
function child(code, opts = {}) { return spawnSync(process.execPath, ['-e', `const L=require(${JSON.stringify(LOCK)});${code}`], { encoding: 'utf8', timeout: 60000, ...opts }); }
function deadPid() { const r = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }); return Number(r.stdout); }

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'phil-pq17-lock-')); fs.chmodSync(root, 0o700);
  const lp = n => path.join(root, n);
  try {
    // L0 platform + placement facts actually observed.
    const me = L.self(), place = L.requirePlacement(root);
    log('L0 identity self-test and local placement accepted', 'observed', { platform: me.platform, fs: place.type, mount: place.mountPoint, pidNamespace: me.pidNamespace, processStart: me.processStart.slice(0, 12) });
    const extra = process.argv[2];
    if (extra) { let err; try { L.requirePlacement(extra); } catch (e) { err = e; } assert.equal(err && err.code, 'EPLACEMENT'); log('L0b non-local filesystem refused', 'observed', { path: extra, type: err.placement && err.placement.type }); }

    // L1 normal acquire/release.
    const h = L.acquire(lp('a.lock'), 'unit'), rec = JSON.parse(fs.readFileSync(lp('a.lock'), 'utf8'));
    assert(L._test.validOwner(rec) && rec.instance === h.instance); assert.equal(fs.statSync(lp('a.lock')).mode & 0o777, 0o600);
    assert.equal(L.classify(lp('a.lock')).status, 'active'); assert.deepEqual(L.strayOwnerTemps(root), []);
    L.release(h); assert(!fs.existsSync(lp('a.lock')));
    log('L1 acquire publishes a complete private owner record; release removes only it', 'observed');

    // L2 contender in another process is refused while held.
    const h2 = L.acquire(lp('b.lock'), 'unit');
    const r2 = child(`try{L.acquire(${JSON.stringify(lp('b.lock'))},'contender');process.exit(0);}catch(e){process.stdout.write(e.code+':'+(e.holder&&e.holder.status));process.exit(3);}`);
    assert.equal(r2.status, 3); assert.equal(r2.stdout, 'ELOCKED:active'); L.release(h2);
    log('L2 second process refused with holder classified active', 'observed', { child: r2.stdout });

    // L3 non-owner release and lost ownership are refused without deleting anything.
    const h3 = L.acquire(lp('c.lock'), 'unit'); const fake = { ...h3, instance: 'f'.repeat(32) };
    assert.throws(() => L.release(fake), e => e.code === 'ELOCKLOST'); assert(fs.existsSync(lp('c.lock')));
    fs.renameSync(lp('c.lock'), lp('c.moved')); writeOwner(lp('c.lock'), owner());          // someone else's instance now at the name
    const before = fs.readFileSync(lp('c.lock')); assert.throws(() => L.release(h3), e => e.code === 'ELOCKLOST');
    assert.deepEqual(fs.readFileSync(lp('c.lock')), before);
    log('L3 release refuses foreign instance and preserves the current file', 'observed');

    // L4 ordinary concurrent contenders: at most one inside the critical section.
    const work = lp('work'); fs.mkdirSync(work, { mode: 0o700 });
    const script = path.join(root, 'contender.cjs');
    fs.writeFileSync(script, `const L=require(${JSON.stringify(LOCK)}),fs=require('fs'),path=require('path');const [lock,dir,n]=process.argv.slice(2);let done=0,violations=0,busy=0;
      (async()=>{while(done<Number(n)){try{await L.withLock(lock,'contender',async()=>{try{fs.writeFileSync(path.join(dir,'inside'),String(process.pid),{flag:'wx'});}catch(e){violations++;}
        fs.appendFileSync(path.join(dir,'log'),process.pid+'\\n');const t=Date.now()+2;while(Date.now()<t);fs.unlinkSync(path.join(dir,'inside'));});done++;}catch(e){if(e.code!=='ELOCKED')throw e;busy++;await new Promise(r=>setTimeout(r,Math.random()*3));}}
      process.stdout.write(JSON.stringify({violations,busy}));})().catch(e=>{console.error(e);process.exit(9);});`);
    const N = 8, ITER = 40;
    const results = await Promise.all(Array.from({ length: N }, () => new Promise(res => { const p = spawn(process.execPath, [script, lp('shared.lock'), work, String(ITER)]); let out = ''; let err = ''; p.stdout.on('data', b => out += b); p.stderr.on('data', b => err += b); p.on('exit', code => res({ code, out, err })); })));
    for (const r of results) assert.equal(r.code, 0, r.err);
    const entries = fs.readFileSync(path.join(work, 'log'), 'utf8').trim().split('\n').length, viol = results.reduce((s, r) => s + JSON.parse(r.out).violations, 0);
    assert(results.every(r => r.code === 0)); assert.equal(viol, 0); assert.equal(entries, N * ITER); assert(!fs.existsSync(lp('shared.lock')));
    log('L4 eight real contenders, 320 critical sections, zero overlap, lock cleanly absent at end', 'observed', { contenders: N, sections: entries, busyRetries: results.reduce((s, r) => s + JSON.parse(r.out).busy, 0) });

    // L5 process exit at each lifecycle boundary (position chosen by hook, exit is a real process death).
    for (const point of ['afterOwnerWritten', 'afterPublish', 'afterAcquire', 'beforeUnlink']) {
      const file = lp('life-' + point + '.lock');
      const r = child(`L._test.hooks[${JSON.stringify(point)}]=()=>process.exit(41);const h=L.acquire(${JSON.stringify(file)},'lifecycle');L.release(h);`);
      assert.equal(r.status, 41, r.stderr);
      const c = L.classify(file), strays = L.strayOwnerTemps(root).filter(n => n.startsWith(path.basename(file)));
      if (point === 'afterOwnerWritten') assert.equal(c, null); else { assert.equal(c.status, 'stale-exited'); assert(L._test.validOwner(JSON.parse(fs.readFileSync(file, 'utf8')))); }
      for (const s of strays) assert.equal(L.classify(path.join(root, s)).status, 'stale-exited');
      log('L5 exit at ' + point + ': ' + (c ? 'complete lock, owner proven stopped' : 'no lock published') + (strays.length ? ' + stray owner temp (stale)' : ''), 'observed (hook-positioned exit)');
    }

    // L6 SIGKILL of a real holder in its critical section.
    const killFile = lp('killed.lock');
    const holder = spawn(process.execPath, ['-e', `const L=require(${JSON.stringify(LOCK)});L.acquire(${JSON.stringify(killFile)},'holder');process.stdout.write('held');setInterval(()=>{},1000);`]);
    await new Promise(res => holder.stdout.once('data', res)); assert.equal(L.classify(killFile).status, 'active');
    holder.kill('SIGKILL'); await new Promise(res => holder.once('exit', res));
    assert.equal(L.classify(killFile).status, 'stale-exited');
    log('L6 SIGKILLed holder: active while alive, stale-exited after death (no time-based guess)', 'observed');

    // L7-L10 classifications that cannot be produced for real here.
    const cases = [
      ['PID reused by a different process instance', owner({ processStart: 'ticks:1' }), 'stale-pid-reused'],
      ['same host, previous boot', owner({ bootId: '00000000-0000-0000-0000-000000000000' }), 'stale-previous-boot'],
      ['foreign host', owner({ hostId: 'linux-machine-id:' + '0'.repeat(32) }), 'foreign'],
      ['foreign PID namespace', owner({ pidNamespace: 'pid:[1]' }), 'foreign'],
      ['dead PID, same boot', owner({ pid: deadPid(), processStart: 'ticks:1' }), 'stale-exited'],
      ['legacy empty', '', 'legacy'], ['legacy bare PID', '12345', 'legacy'], ['legacy PQ-14 service owner', '{"pid":12345,"owner":"ab"}', 'legacy'],
      ['legacy PQ-11 action owner', '{"pid":12345,"created":"x"}', 'legacy'], ['unparseable', '{"pid":', 'unknown'],
      ['schema-valid plus extra field', { ...owner(), extra: 1 }, 'unknown'], ['wrong schema', { ...owner(), schema: 'Other' }, 'unknown']
    ];
    for (const [name, o, want] of cases) { const f = lp('class.lock'); writeOwner(f, o); assert.equal(L.classify(f).status, want, name); fs.unlinkSync(f); }
    log('L7-L10 classification matrix (PID reuse, reboot, foreign host/namespace, legacy, malformed)', 'simulated owner records', { cases: cases.map(c => c[0] + ' -> ' + c[2]) });

    // L11 unverifiable local identity: refuse to classify or acquire.
    writeOwner(lp('id.lock'), owner());
    L._test.setAdapter({ ...L._test.adapter(), hostId() { throw Object.assign(new Error('no machine-id'), { code: 'EIDENTITY' }); } });
    assert.equal(L.classify(lp('id.lock')).status, 'unknown'); assert.throws(() => L.acquire(lp('id2.lock'), 'x'), e => e.code === 'EIDENTITY');
    L._test.setAdapter(null); L._test.resetCaches();
    log('L11 missing host identity: owners become unknown and acquisition is refused', 'simulated adapter failure');

    // L12 macOS sync-root refusal using a darwin-shaped adapter (real darwin commands are NOT exercised here).
    const fakeHome = lp('home'); fs.mkdirSync(path.join(fakeHome, 'Documents', 'session'), { recursive: true }); const realHome = process.env.HOME; process.env.HOME = fakeHome;
    L._test.setAdapter({ ...L._test.linuxAdapter(), platform: 'darwin', fsInfo: () => ({ mountPoint: '/', type: 'apfs', local: true }) });
    let syncErr; try { L.requirePlacement(path.join(fakeHome, 'Documents', 'session')); } catch (e) { syncErr = e; }
    assert.equal(syncErr && syncErr.code, 'EPLACEMENT'); assert(L.requirePlacement(fakeHome).supported);
    process.env.HOME = realHome; L._test.setAdapter(null); L._test.resetCaches();
    log('L12 darwin rules: ~/Documents session refused, other local path accepted', 'simulated darwin adapter');

    // L13 moving a reviewed stale lock: exact-bytes and liveness re-check.
    const ev = lp('evidence'); fs.mkdirSync(ev, { mode: 0o700 });
    writeOwner(lp('m.lock'), owner({ pid: deadPid(), processStart: 'ticks:1' })); const mh = L.classify(lp('m.lock')).hash;
    assert.throws(() => L.moveReviewedStale(lp('m.lock'), '0'.repeat(64), path.join(ev, 'm')), e => e.code === 'ELOCKCHANGED');
    writeOwner(lp('n.lock'), owner()); assert.throws(() => L.moveReviewedStale(lp('n.lock'), L.classify(lp('n.lock')).hash, path.join(ev, 'n')), e => e.code === 'ELOCKACTIVE');
    const mb = fs.readFileSync(lp('m.lock')); L.moveReviewedStale(lp('m.lock'), mh, path.join(ev, 'm'));
    assert(!fs.existsSync(lp('m.lock'))); assert.deepEqual(fs.readFileSync(path.join(ev, 'm')), mb); assert(fs.existsSync(lp('n.lock')));
    log('L13 stale move requires reviewed hash and proven-stopped owner; bytes preserved; active owner untouched', 'observed + simulated owners');

    // L14 guard takeover: two concurrent takers -> one winner; interrupted takeover is resumable.
    const guard = lp('recovery.guard'); writeOwner(guard, owner({ pid: deadPid(), processStart: 'ticks:1' })); const gh = L.classify(guard).hash;
    const taker = `try{const d=L.takeoverStaleGuard(${JSON.stringify(guard)},${JSON.stringify(gh)},${JSON.stringify(lp('marks'))},${JSON.stringify(lp('gev'))});process.stdout.write(d.moved?'moved':'resumed-noop');}catch(e){process.stdout.write(e.code);}`;
    const takers = await Promise.all([0, 1, 2].map(() => new Promise(res => { const p = spawn(process.execPath, ['-e', `const L=require(${JSON.stringify(LOCK)});${taker}`]); let o = ''; p.stdout.on('data', b => o += b); p.on('exit', () => res(o)); })));
    assert.equal(takers.filter(x => x === 'moved').length, 1, JSON.stringify(takers)); assert(takers.every(x => ['moved', 'resumed-noop', 'ELOCKED', 'ELOCKCHANGED'].includes(x)));
    log('L14a three concurrent takeovers of one stale guard: exactly one moves it', 'observed', { outcomes: takers });
    const guard2 = lp('g2/recovery.guard'); fs.mkdirSync(path.dirname(guard2), { mode: 0o700 }); writeOwner(guard2, owner({ pid: deadPid(), processStart: 'ticks:1' })); const g2h = L.classify(guard2).hash;
    const interrupted = child(`L._test.hooks.afterTakeoverMarker=()=>process.exit(42);L.takeoverStaleGuard(${JSON.stringify(guard2)},${JSON.stringify(g2h)},${JSON.stringify(lp('marks2'))},${JSON.stringify(lp('gev2'))});`);
    assert.equal(interrupted.status, 42); assert(fs.existsSync(guard2));
    const resumed = L.takeoverStaleGuard(guard2, g2h, lp('marks2'), lp('gev2'));
    assert(resumed.moved && !fs.existsSync(guard2) && fs.existsSync(resumed.dest)); assert.equal(fs.readdirSync(lp('marks2')).filter(n => n.startsWith('takeover-')).length, 2);
    log('L14b takeover interrupted after its marker is resumed through a marker chain; evidence kept', 'observed (hook-positioned exit)');

    // L15 repeated recovery on a clean state is a no-op and active locks are never moved.
    writeOwner(lp('live.lock'), owner()); const lb = fs.readFileSync(lp('live.lock'));
    for (let i = 0; i < 3; i++) assert.throws(() => L.moveReviewedStale(lp('live.lock'), L.sha(lb), path.join(ev, 'live' + i)), e => e.code === 'ELOCKACTIVE');
    assert.deepEqual(fs.readFileSync(lp('live.lock')), lb);
    log('L15 repeated attempts against an active owner never move it', 'observed');

    const out = { schema: 'Phil.PQ17.LockTests.v1', node: process.version, platform: process.platform + '/' + process.arch, passed: checks.length, checks };
    fs.mkdirSync(path.join(__dirname, 'results'), { recursive: true }); fs.writeFileSync(path.join(__dirname, 'results/lock-tests.json'), JSON.stringify(out, null, 2) + '\n');
    console.log(JSON.stringify({ passed: checks.length }));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
})().catch(e => { console.error(e); process.exitCode = 1; });
