// PQ-17 session-level recovery tests on a disposable PQ-16-format session (no chain, no Hardhat).
// Real noble SLH-DSA signer states, sealed key record, authenticated operation index, relay-signed
// journal. Process deaths are real; their position is chosen with lock.cjs test hooks.
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const assert = require('node:assert/strict'), { spawn, spawnSync } = require('node:child_process');
const here = __dirname, P16 = path.join(here, '../pq-16');
const req = require('node:module').createRequire(path.join(here, '../pq-01/package.json')), e = req('ethers');
const L = require('./lock.cjs'), J = require('./journal.cjs'), S = require('./signer.cjs'), R = require('./recovery.cjs');
const D = require(path.join(P16, 'storage.cjs')), Records = require(path.join(P16, 'records.cjs'));
const checks = [], log = (id, kind, detail) => { checks.push({ id, kind, detail }); console.log('PASS ' + id + ' [' + kind + ']' + (detail ? ' ' + JSON.stringify(detail) : '')); };
const MOD = n => JSON.stringify(path.join(here, n));
function child(code) { return spawnSync(process.execPath, ['-e', `const fs=require('fs');const L=require(${MOD('lock.cjs')});${code}`], { encoding: 'utf8', timeout: 120000 }); }
const LOCKISH = /(\.lock|\.action-lock|recovery\.guard|\.owner-[0-9a-f]{16,32})$/;
function walletBytes(dir) { const out = {}; (function walk(d, rel) { for (const n of fs.readdirSync(d)) { const p = path.join(d, n), r = rel ? rel + '/' + n : n; if (r === 'recovery-evidence') continue; const st = fs.lstatSync(p); if (st.isDirectory()) walk(p, r); else if (!LOCKISH.test(n)) out[r] = L.sha(fs.readFileSync(p)); } })(dir, ''); return out; }

const SPEND = 'tuple(uint256 epoch,uint256 nonce,uint64 validAfter,uint64 validUntil,address asset,address recipient,uint256 amount,address feeRecipient,uint256 fee,uint32 assetGas,uint32 feeGas)';
const abi = JSON.parse(new e.Interface([`function transfer(${SPEND} s,uint8[2] slots,bytes[2] sigs) returns (bool success)`, `function transferDigest(${SPEND} s) view returns (bytes32)`]).formatJson());

async function buildSession(root) {
  const sph = (await import(req.resolve('@noble/post-quantum/slh-dsa.js'))).slh_dsa_sha2_128s;
  const dir = path.join(root, 'session'); fs.mkdirSync(dir, { mode: 0o700 });
  const keys = [0, 1, 2].map(() => sph.keygen()), publisher = sph.keygen(), relay = e.Wallet.createRandom();
  const account = e.Wallet.createRandom().address.toLowerCase(), enrollment = { account, fixture: 'pq17-recovery-tests' };
  const trusted = { chainId: '31337', genesisHash: e.keccak256('0x01'), account, accountCodehash: e.keccak256('0x6000'), relay: relay.address.toLowerCase(), abi };
  const now = Math.floor(Date.now() / 1000), sessionId = crypto.randomBytes(32).toString('hex');
  const anchor = { schema: 'Phil.PQ07.TrustedLabAnchor.v1', checkpoint: { chainId: '31337', blockNumber: '5', blockHash: e.keccak256('0x05'), stateRoot: e.keccak256('0x06'), timestamp: String(now) }, policy: { maxAgeSeconds: 120, minimumBlockNumber: '5' }, enrollment };
  const update = { anchor, signature: e.hexlify(sph.sign(e.getBytes(S.checkpointDigest(anchor)), publisher.secretKey, { context: e.toUtf8Bytes('Phil.PQ08.Checkpoint.v1') })) };
  const devices = [0, 2].map(slot => ({ slot, password: crypto.randomBytes(32).toString('hex') }));
  const paths = slot => ({ state: path.join(dir, 'signers/state', slot + '.json'), witness: path.join(dir, 'signers/witness', slot + '.json') });
  for (const d of devices) await S.create(paths(d.slot), d.password, { secretKey: keys[d.slot].secretKey, publicKey: keys[d.slot].publicKey, publisherKey: publisher.publicKey, update }, now);
  for (const sub of ['signers', 'signers/state', 'signers/witness']) fs.chmodSync(path.join(dir, sub), 0o700);
  const request = { epoch: '0', nonce: '0', validAfter: String(now - 1), validUntil: String(now + 600), asset: e.ZeroAddress, recipient: e.Wallet.createRandom().address.toLowerCase(), amount: '1000', feeRecipient: e.Wallet.createRandom().address.toLowerCase(), fee: '10', assetGas: '200000', feeGas: '50000' };
  const digest = e.keccak256(e.toUtf8Bytes('fixture-digest'));
  const data = new e.Interface(abi).encodeFunctionData('transfer', [request, [0, 2], ['0x' + '11'.repeat(7856), '0x' + '22'.repeat(7856)]]);
  const raw = await relay.signTransaction({ type: 0, chainId: 31337, nonce: 0, gasLimit: 16777216, gasPrice: 1n, to: account, data });
  const password = crypto.randomBytes(24).toString('hex');
  D.atomic(path.join(dir, 'keys.json'), D.seal({ schema: 'Phil.PQ16.KeyMaterial.v1', sessionId, enrollment, secrets: { devices } }, password));
  D.atomic(path.join(dir, 'metadata.json'), { schema: 'Phil.PQ16.Session.v1', sessionId, enrollment, keys: keys.map(k => e.hexlify(k.publicKey)), trusted });
  const op = { id: '1', kind: 'transfer', state: 'submission_unknown', request, digest, context: 'Phil.PQ.Transfer.v1', signatures: new Map(), hash: e.keccak256(raw) };
  Records.open(dir).save(new Map([['1', op]]), password, enrollment, sessionId);
  fs.mkdirSync(path.join(dir, 'journal'), { mode: 0o700 });
  J.prepare(path.join(dir, 'journal/1.json'), { raw, method: 'transfer', request, digest }, trusted);
  keys.forEach(k => k.secretKey.fill(0)); publisher.secretKey.fill(0);
  return { dir, password, paths, devices, jf: path.join(dir, 'journal/1.json') };
}
const plan = fx => R.inspect(fx.dir, fx.password);
const codes = p => p.issues.map(i => i.code + (i.status ? ':' + i.status : ''));
function quarantineAll(fx) { const p = plan(fx); assert(p.canQuarantine, JSON.stringify(codes(p))); return R.quarantine(fx.dir, fx.password, p.id, 'QUARANTINE ' + p.id); }

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'phil-pq17-recovery-')); fs.chmodSync(root, 0o700);
  try {
    const fx = await buildSession(root), base = walletBytes(fx.dir);
    let p = plan(fx); assert.equal(p.canQuarantine, false); assert.deepEqual(p.issues, []); assert.equal(p.locks.length, 0);
    log('R0 consistent PQ-16-format session, no locks: nothing to do', 'observed');

    // R1 (was F02-04/C1): death while holding the journal writer lock.
    let r = child(`const J=require(${MOD('journal.cjs')});const t=JSON.parse(fs.readFileSync(${JSON.stringify(path.join(fx.dir, 'metadata.json'))})).trusted;
      L._test.hooks.afterAcquire=({lockPath})=>{if(lockPath.endsWith('1.json.lock'))process.exit(43);};J.write(${JSON.stringify(fx.jf)},JSON.parse(fs.readFileSync(${JSON.stringify(fx.jf)})),t);`);
    assert.equal(r.status, 43, r.stderr); assert(L._test.validOwner(JSON.parse(fs.readFileSync(fx.jf + '.lock', 'utf8'))));
    let q = quarantineAll(fx); assert.deepEqual(q.quarantined.filter(f => !/\.owner-/.test(f)), ['journal/1.json.lock']);
    J.write(fx.jf, JSON.parse(fs.readFileSync(fx.jf)), JSON.parse(fs.readFileSync(path.join(fx.dir, 'metadata.json'))).trusted);
    assert.deepEqual(walletBytes(fx.dir), base);
    log('R1 crash holding journal writer lock: owner-complete, proven stale, quarantined; later writes succeed; wallet bytes unchanged', 'observed (hook-positioned exit)', { moved: q.quarantined });

    // R2: death while holding a signer state lock.
    r = child(`const S=require(${MOD('signer.cjs')});L._test.hooks.afterAcquire=({lockPath})=>{if(lockPath.endsWith('0.json.lock'))process.exit(44);};S.inspect(${JSON.stringify(fx.paths(0))},${JSON.stringify(fx.devices[0].password)});`);
    assert.equal(r.status, 44, r.stderr); q = quarantineAll(fx); assert(q.quarantined.includes('signers/state/0.json.lock'));
    assert.equal((await S.inspect(fx.paths(0), fx.devices[0].password)).revision, 0); assert.deepEqual(walletBytes(fx.dir), base);
    log('R2 crash holding signer lock: recovered by confirmed quarantine; signer usable; bytes unchanged', 'observed (hook-positioned exit)');

    // R3 (was C3): death inside service start strands guard + service lock.
    r = child(`const R=require(${MOD('recovery.cjs')});L._test.hooks.afterAcquire=({lockPath})=>{if(lockPath.endsWith('service.lock'))process.exit(45);};R.acquireService(${JSON.stringify(fx.dir)});`);
    assert.equal(r.status, 45, r.stderr);
    assert.throws(() => R.acquireService(fx.dir), x => x.code === 'ELOCKED'); assert.throws(() => plan(fx), x => x.code === 'ELOCKED');
    const g = R.reviewGuard(fx.dir); assert(g.present && g.canTakeOver && g.status === 'stale-exited');
    assert.throws(() => R.takeoverGuard(fx.dir, g.hash, 'yes'), /exact guard confirmation/);
    R.takeoverGuard(fx.dir, g.hash, g.approval); p = plan(fx); assert(p.locks.some(l => l.file === 'service.lock' && l.status === 'stale-exited'));
    quarantineAll(fx); const rel = R.acquireService(fx.dir); rel(); assert.deepEqual(walletBytes(fx.dir), base);
    log('R3 crash during service start: start/inspect refuse, guard takeover after exact confirmation, service lock quarantined, restart succeeds', 'observed (hook-positioned exit)');

    // R4 (was C4): foreign-host owner is refused, nothing moved.
    const me = L.self(), foreign = { schema: L.SCHEMA, purpose: 'signer-state', lock: '0.json.lock', instance: crypto.randomBytes(16).toString('hex'), platform: me.platform, hostId: 'linux-machine-id:' + 'a'.repeat(32), bootId: me.bootId, pidNamespace: me.pidNamespace, pid: 4000000, processStart: 'ticks:1', createdAt: new Date().toISOString() };
    fs.writeFileSync(fx.paths(0).state + '.lock', JSON.stringify(foreign), { mode: 0o600 }); const fb = fs.readFileSync(fx.paths(0).state + '.lock');
    p = plan(fx); assert(!p.canQuarantine && codes(p).includes('LOCK_OWNER_FOREIGN:foreign')); assert.throws(() => R.quarantine(fx.dir, fx.password, p.id, 'QUARANTINE ' + p.id), /recovery is blocked/);
    assert.deepEqual(fs.readFileSync(fx.paths(0).state + '.lock'), fb);
    log('R4 foreign-host owner (PID invisible here) is refused and preserved', 'simulated owner record', { issues: codes(p) });
    fs.unlinkSync(fx.paths(0).state + '.lock');   // test cleanup of our own synthetic record

    // R5 legacy (PQ-16 style) owners are refused.
    for (const [f, bytes] of [['journal/1.json.lock', ''], ['signers/state/2.json.lock', '4242'], ['journal/1.json.action-lock', '{"pid":4242,"created":"x"}']]) {
      fs.writeFileSync(path.join(fx.dir, f), bytes, { mode: 0o600 }); p = plan(fx); assert(!p.canQuarantine && codes(p).some(c => c.startsWith('LOCK_OWNER_LEGACY')), f); fs.unlinkSync(path.join(fx.dir, f));
    }
    log('R5 legacy empty / bare-PID / PQ-11 action owners refused (no PID-only clearance)', 'simulated legacy files');

    // R6 live owner refused; the same lock becomes recoverable only after the owner really dies.
    const holder = spawn(process.execPath, ['-e', `const L=require(${MOD('lock.cjs')});L.acquire(${JSON.stringify(fx.paths(2).state + '.lock')},'signer-state');process.stdout.write('held');setInterval(()=>{},1000);`]);
    await new Promise(res => holder.stdout.once('data', res));
    p = plan(fx); assert(codes(p).includes('LOCK_OWNER_ACTIVE:active'));
    holder.kill('SIGKILL'); await new Promise(res => holder.once('exit', res));
    p = plan(fx); assert(p.canQuarantine && p.locks.find(l => l.file === 'signers/state/2.json.lock').status === 'stale-exited'); quarantineAll(fx);
    log('R6 active owner refused; after real SIGKILL the same lock is proven stale and recoverable', 'observed');

    // R7 interrupted quarantine, then resumed after guard takeover.
    for (const [code, exit] of [[`const J=require(${MOD('journal.cjs')});const t=JSON.parse(fs.readFileSync(${JSON.stringify(path.join(fx.dir, 'metadata.json'))})).trusted;L._test.hooks.afterAcquire=({lockPath})=>{if(lockPath.endsWith('1.json.lock'))process.exit(46);};J.write(${JSON.stringify(fx.jf)},JSON.parse(fs.readFileSync(${JSON.stringify(fx.jf)})),t);`, 46],
      [`const S=require(${MOD('signer.cjs')});L._test.hooks.afterAcquire=({lockPath})=>{if(lockPath.endsWith('2.json.lock'))process.exit(47);};S.inspect(${JSON.stringify(fx.paths(2))},${JSON.stringify(fx.devices[1].password)});`, 47]]) {
      r = child(code); assert.equal(r.status, exit, r.stderr);
    }
    p = plan(fx); assert(p.canQuarantine); const firstPlan = p;
    r = child(`const R=require(${MOD('recovery.cjs')});let n=0;L._test.hooks.beforeMove=()=>{if(++n===2)process.exit(48);};R.quarantine(${JSON.stringify(fx.dir)},${JSON.stringify(fx.password)},${JSON.stringify(p.id)},${JSON.stringify('QUARANTINE ' + p.id)});`);
    assert.equal(r.status, 48, r.stderr);
    const ev = path.join(fx.dir, 'recovery-evidence'), partial = fs.readdirSync(ev).filter(n => n.startsWith('locks-')).map(n => path.join(ev, n)).find(d => fs.existsSync(path.join(d, 'manifest.json')) && !fs.existsSync(path.join(d, 'complete.json')));
    assert(partial, 'interrupted run leaves a manifest without complete.json');
    assert.throws(() => plan(fx), x => x.code === 'ELOCKED');
    const g7 = R.reviewGuard(fx.dir); assert(g7.canTakeOver); R.takeoverGuard(fx.dir, g7.hash, g7.approval);
    p = plan(fx); assert(p.canQuarantine && p.locks.length < firstPlan.locks.length && p.id !== firstPlan.id); quarantineAll(fx);
    p = plan(fx); assert.equal(p.locks.length, 0); assert.deepEqual(walletBytes(fx.dir), base);
    log('R7 quarantine interrupted mid-way: evidence marks it incomplete; guard takeover; fresh plan finishes the rest', 'observed (hook-positioned exit)', { firstPlanLocks: firstPlan.locks.length });

    // R8 repeated recovery is a no-op; stale plan IDs and wrong confirmations are refused.
    p = plan(fx); assert(!p.canQuarantine); assert.throws(() => R.quarantine(fx.dir, fx.password, firstPlan.id, 'QUARANTINE ' + firstPlan.id), /recovery is blocked/);
    r = child(`const J=require(${MOD('journal.cjs')});const t=JSON.parse(fs.readFileSync(${JSON.stringify(path.join(fx.dir, 'metadata.json'))})).trusted;L._test.hooks.afterAcquire=({lockPath})=>{if(lockPath.endsWith('1.json.lock'))process.exit(49);};J.write(${JSON.stringify(fx.jf)},JSON.parse(fs.readFileSync(${JSON.stringify(fx.jf)})),t);`);
    p = plan(fx); assert.throws(() => R.quarantine(fx.dir, fx.password, p.id, 'QUARANTINE nope'), /exact plan confirmation/);
    fs.appendFileSync(path.join(fx.dir, 'metadata.json'), ' '); assert.throws(() => R.quarantine(fx.dir, fx.password, p.id, 'QUARANTINE ' + p.id), /session changed/);
    fs.writeFileSync(path.join(fx.dir, 'metadata.json'), fs.readFileSync(path.join(fx.dir, 'metadata.json'), 'utf8').trimEnd()); quarantineAll(fx);
    log('R8 repeated recovery no-op; wrong confirmation and changed session (stale plan) refused', 'observed');

    // R9 cross-version mutual exclusion with the PQ-16 entry point (same lock names, existence semantics).
    const R16 = require(path.join(P16, 'recovery.cjs'));
    const rel9 = R.acquireService(fx.dir); assert.throws(() => R16.acquireService(fx.dir), x => x.code === 'EEXIST'); rel9();
    const rel16 = R16.acquireService(fx.dir); let e9; try { R.acquireService(fx.dir); } catch (x) { e9 = x; }
    assert.equal(e9.code, 'ELOCKED'); assert.equal(e9.holder.status, 'legacy'); rel16();
    log('R9 PQ-16 and PQ-17 service starts exclude each other; PQ-16 owner seen as legacy, not cleared', 'observed');

    // R10 recovery is side-effect-free for wallet state and imports no signing/broadcast path.
    const src = fs.readFileSync(path.join(here, 'recovery.cjs'), 'utf8');
    assert(!/signTransfer|signRevocation|sendRawTransaction|broadcast\(|\.sign\(/.test(src.replace(/Nothing was signed or broadcast/g, '')));
    assert.deepEqual(walletBytes(fx.dir), base);
    const evidence = []; (function walk(d) { for (const n of fs.readdirSync(d)) { const pth = path.join(d, n); fs.lstatSync(pth).isDirectory() ? walk(pth) : evidence.push(path.relative(ev, pth)); } })(ev);
    assert(evidence.every(n => /manifest\.json$|complete\.json$|__|service\.lock$|recovery\.guard\.|takeover-|\.owner-/.test(n)), JSON.stringify(evidence));
    log('R10 all vault/key/operation/index/signer/witness/journal bytes identical after every recovery; evidence holds only locks and manifests', 'observed', { evidenceFiles: evidence.length });

    const out = { schema: 'Phil.PQ17.RecoveryTests.v1', node: process.version, platform: process.platform + '/' + process.arch, passed: checks.length, checks };
    fs.mkdirSync(path.join(here, 'results'), { recursive: true }); fs.writeFileSync(path.join(here, 'results/recovery-tests.json'), JSON.stringify(out, null, 2) + '\n');
    console.log(JSON.stringify({ passed: checks.length }));
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
})().catch(err => { console.error(err); process.exitCode = 1; });
