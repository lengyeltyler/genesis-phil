// Claude review 02 — crash-boundary and recovery tests. No chain, no Hardhat.
// Builds a disposable, internally consistent PQ-13/14 session in os.tmpdir() using the
// project's own modules (real noble SLH-DSA keys for signer states, real sealed vault,
// a valid relay-signed journal) and then simulates process death at specific points by
// replacing an fs function with process.exit() inside a child process.
// Usage: node crash-locks.cjs <research-dir>      (research-dir contains pq-01..pq-15)
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const assert = require('node:assert/strict'), { spawnSync } = require('node:child_process');
const R0 = path.resolve(process.argv[2] || path.join(__dirname, '../..'));
const req = require('node:module').createRequire(path.join(R0, 'pq-01/package.json')), e = req('ethers');
const D = require(path.join(R0, 'pq-13/storage.cjs')), J = require(path.join(R0, 'pq-11/journal.cjs'));
const S = require(path.join(R0, 'pq-09/signer.cjs')), R = require(path.join(R0, 'pq-14/recovery.cjs'));
const results = [];
const record = (id, kind, observed, ok = true) => { results.push({ id, kind, ok, observed }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ': ' + JSON.stringify(observed)); };

// Minimal ABI: only what journal validation/reconciliation uses.
const SPEND = 'tuple(uint256 epoch,uint256 nonce,uint64 validAfter,uint64 validUntil,address asset,address recipient,uint256 amount,address feeRecipient,uint256 fee,uint32 assetGas,uint32 feeGas)';
const abi = new e.Interface([
  `function transfer(${SPEND} s,uint8[2] slots,bytes[2] sigs) returns (bool success)`,
  `function transferDigest(${SPEND} s) view returns (bytes32)`,
  'function revokeSpend(tuple(uint256 epoch,uint256 nonce,uint64 validAfter,uint64 validUntil) s,uint8[2] slots,bytes[2] sigs)',
  'function revokeDigest(tuple(uint256 epoch,uint256 nonce,uint64 validAfter,uint64 validUntil) s) view returns (bytes32)',
  'event TransferResult(bytes32 indexed digest,uint256 indexed nonce,bool success)',
  'event SpendRevoked(bytes32 indexed digest,uint256 indexed oldNonce,uint256 newNonce)'
]).formatJson();
const iface = new e.Interface(abi);

async function buildSession(root) {
  const sph = (await import(req.resolve('@noble/post-quantum/slh-dsa.js'))).slh_dsa_sha2_128s;
  const dir = path.join(root, 'session'); fs.mkdirSync(dir, { mode: 0o700 });
  const keys = [0, 1, 2].map(() => sph.keygen()), publisher = sph.keygen(), relay = e.Wallet.createRandom();
  const account = e.Wallet.createRandom().address.toLowerCase(), code = '0x6000';
  const enrollment = { account, fixture: 'claude-review-02' };
  const trusted = { chainId: '31337', genesisHash: e.keccak256('0x01'), account, accountCodehash: e.keccak256(code), relay: relay.address.toLowerCase(), abi: JSON.parse(abi) };
  const now = Math.floor(Date.now() / 1000);
  const anchor = { schema: 'Phil.PQ07.TrustedLabAnchor.v1', checkpoint: { chainId: '31337', blockNumber: '5', blockHash: e.keccak256('0x05'), stateRoot: e.keccak256('0x06'), timestamp: String(now) }, policy: { maxAgeSeconds: 120, minimumBlockNumber: '5' }, enrollment };
  const update = { anchor, signature: e.hexlify(sph.sign(e.getBytes(S.checkpointDigest(anchor)), publisher.secretKey, { context: e.toUtf8Bytes('Phil.PQ08.Checkpoint.v1') })) };
  const devices = [0, 2].map(slot => ({ slot, password: crypto.randomBytes(32).toString('hex') }));
  const paths = slot => ({ state: path.join(dir, 'signers/state', slot + '.json'), witness: path.join(dir, 'signers/witness', slot + '.json') });
  for (const d of devices) await S.create(paths(d.slot), d.password, { secretKey: keys[d.slot].secretKey, publicKey: keys[d.slot].publicKey, publisherKey: publisher.publicKey, update }, now);
  for (const sub of ['signers', 'signers/state', 'signers/witness']) fs.chmodSync(path.join(dir, sub), 0o700);
  const request = { epoch: '0', nonce: '0', validAfter: String(now - 1), validUntil: String(now + 600), asset: e.ZeroAddress, recipient: e.Wallet.createRandom().address.toLowerCase(), amount: '1000', feeRecipient: e.Wallet.createRandom().address.toLowerCase(), fee: '10', assetGas: '200000', feeGas: '50000' };
  const digest = e.keccak256(e.toUtf8Bytes('fixture-digest'));
  const data = iface.encodeFunctionData('transfer', [request, [0, 2], ['0x' + '11'.repeat(7856), '0x' + '22'.repeat(7856)]]);
  const raw = await relay.signTransaction({ type: 0, chainId: 31337, nonce: 0, gasLimit: 16777216, gasPrice: 1n, to: account, data });
  const password = crypto.randomBytes(24).toString('hex');
  const op = { id: '1', kind: 'transfer', state: 'submission_unknown', request, digest, context: 'Phil.PQ.Transfer.v1', signatures: [], hash: e.keccak256(raw) };
  D.atomic(path.join(dir, 'vault.json'), D.seal({ schema: 'Phil.PQ13.Coordinator.v1', enrollment, secrets: { devices }, operations: [op] }, password));
  D.atomic(path.join(dir, 'metadata.json'), { enrollment, keys: keys.map(k => e.hexlify(k.publicKey)), trusted });
  fs.mkdirSync(path.join(dir, 'journal'), { mode: 0o700 });
  J.prepare(path.join(dir, 'journal/1.json'), { raw, method: 'transfer', request, digest }, trusted);
  keys.forEach(k => k.secretKey.fill(0));
  const nextUpdate = (n, ts) => { const a = { ...anchor, checkpoint: { ...anchor.checkpoint, blockNumber: String(n), blockHash: e.keccak256('0x' + n.toString(16).padStart(2, '0')), timestamp: String(ts) }, policy: { maxAgeSeconds: 120, minimumBlockNumber: String(n) } }; return { anchor: a, signature: e.hexlify(sph.sign(e.getBytes(S.checkpointDigest(a)), publisher.secretKey, { context: e.toUtf8Bytes('Phil.PQ08.Checkpoint.v1') })) }; };
  return { nextUpdate, dir, password, trusted, digest, request, data, hash: e.keccak256(raw), devices, paths, account };
}

// Stub RPC that is self-consistent for J.reconcile (no chain; trusted-RPC model).
function stubRpc(fx, { mined }) {
  const block = e.keccak256('0x0b');
  const ev = iface.encodeEventLog('TransferResult', [fx.digest, BigInt(fx.request.nonce), true]);
  return async (method, params) => {
    switch (method) {
      case 'eth_chainId': return '0x7a69';
      case 'eth_getBlockByNumber': return params[0] === '0x0' ? { hash: fx.trusted.genesisHash } : { hash: block };
      case 'eth_getCode': return '0x6000';
      case 'eth_getTransactionReceipt': return mined() ? { transactionHash: fx.hash, blockNumber: '0x9', blockHash: block, status: '0x1', logs: [{ address: fx.account, topics: ev.topics, data: ev.data }] } : null;
      case 'eth_getTransactionByHash': return { hash: fx.hash, to: fx.account, input: fx.data };
      case 'eth_call': return e.AbiCoder.defaultAbiCoder().encode(['bytes32'], [fx.digest]);
      case 'eth_getTransactionCount': return '0x0';
      case 'eth_sendRawTransaction': return fx.hash;
      default: throw new Error('stub: ' + method);
    }
  };
}

// Run `body` in a child process with an fs function replaced by a hard exit (simulated SIGKILL).
function crashChild(body) {
  const script = `const fs=require('node:fs');${body}`;
  const r = spawnSync(process.execPath, ['-e', script], { encoding: 'utf8', timeout: 120000 });
  return { status: r.status, signal: r.signal, stderr: (r.stderr || '').slice(-300) };
}

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'phil-claude02-')); fs.chmodSync(root, 0o700);
  try {
    const fx = await buildSession(root), dir = fx.dir, jf = path.join(dir, 'journal/1.json');
    const base = R.inspect(dir, fx.password);
    record('C0 fixture is internally consistent', 'executed', { issues: base.issues.map(i => i.code), locks: base.locks.length }, base.issues.length === 0 && base.locks.length === 0);

    // C1: process dies inside J.write after acquiring its writer lock (lock file never gets owner data).
    const c1 = crashChild(`const J=require(${JSON.stringify(path.join(R0, 'pq-11/journal.cjs'))});
      const t=JSON.parse(fs.readFileSync(${JSON.stringify(path.join(dir, 'metadata.json'))})).trusted;
      const real=fs.renameSync; fs.renameSync=(a,b)=>{ if(String(b).endsWith('1.json')) process.exit(137); return real(a,b); };
      const r=JSON.parse(fs.readFileSync(${JSON.stringify(jf)})); J.write(${JSON.stringify(jf)},r,t);`);
    const lockBytes = fs.readFileSync(jf + '.lock');
    record('C1 crash during journal write leaves an ownerless (empty) writer lock', 'executed', { childExit: c1.status, lockBytes: lockBytes.length }, c1.status === 137 && lockBytes.length === 0);
    let err = null; try { await J.reconcile(jf, fx.trusted, stubRpc(fx, { mined: () => false })); } catch (x) { err = x.code || x.message; }
    record('C1b every later journal write fails', 'executed', { error: err }, err === 'EEXIST');
    const p1 = R.inspect(dir, fx.password);
    record('C1c recovery refuses to clear it (no tool path forward)', 'executed', { canQuarantine: p1.canQuarantine, issues: p1.issues.map(i => i.code + (i.file ? ':' + i.file : '')) }, !p1.canQuarantine && p1.issues.some(i => i.code === 'LOCK_OWNER_NOT_STOPPED'));
    fs.unlinkSync(jf + '.lock'); // test cleanup of our own simulated crash artifact

    // C2: crash in signer lock between O_EXCL create and PID write.
    const sp = fx.paths(0);
    const c2 = crashChild(`const S=require(${JSON.stringify(path.join(R0, 'pq-09/signer.cjs'))});
      const real=fs.writeFileSync; fs.writeFileSync=(f,d,...a)=>{ if(typeof f==='number'&&/^[0-9]+$/.test(String(d))) process.exit(137); return real(f,d,...a); };
      S.inspect(${JSON.stringify(sp)}, ${JSON.stringify(fx.devices[0].password)});`);
    const sl = fs.readFileSync(sp.state + '.lock');
    const p2 = R.inspect(dir, fx.password);
    record('C2 crash in signer lock acquisition leaves empty lock; recovery blocked', 'executed', { childExit: c2.status, lockBytes: sl.length, canQuarantine: p2.canQuarantine, issues: p2.issues.map(i => i.code) }, c2.status === 137 && sl.length === 0 && !p2.canQuarantine);
    fs.unlinkSync(sp.state + '.lock');

    // C3: crash in service lease acquisition strands BOTH service.lock (empty) and recovery.guard.
    const c3 = crashChild(`const R=require(${JSON.stringify(path.join(R0, 'pq-14/recovery.cjs'))});
      const real=fs.writeFileSync; fs.writeFileSync=(f,d,...a)=>{ if(typeof f==='number'&&String(d).includes('"owner"')) process.exit(137); return real(f,d,...a); };
      R.acquireService(${JSON.stringify(dir)});`);
    const stranded = ['service.lock', 'recovery.guard'].map(f => [f, fs.existsSync(path.join(dir, f)) ? fs.readFileSync(path.join(dir, f), 'utf8') : null]);
    let e3 = null; try { R.inspect(dir, fx.password); } catch (x) { e3 = x.code || x.message; }
    let e3b = null; try { R.acquireService(dir); } catch (x) { e3b = x.code || x.message; }
    record('C3 crash during service start strands guard + empty service lock; inspect and restart both refuse', 'executed', { childExit: c3.status, stranded, inspect: e3, restart: e3b }, c3.status === 137 && e3 === 'EEXIST' && e3b === 'EEXIST');
    for (const f of ['service.lock', 'recovery.guard']) fs.rmSync(path.join(dir, f), { force: true });

    // C4: host-local PID semantics. A lock whose owner PID does not exist ON THIS HOST is treated as
    // stopped and quarantined — even if the owner is alive elsewhere (other host/VM/container sharing
    // the folder, e.g. a cloud-synced directory). Simulated with an unused PID.
    let ghost = 4000000; while (true) { try { process.kill(ghost, 0); ghost++; } catch (x) { if (x.code === 'ESRCH') break; ghost++; } }
    fs.writeFileSync(sp.state + '.lock', String(ghost), { mode: 0o600 });
    const p4 = R.inspect(dir, fx.password);
    const q4 = p4.canQuarantine ? R.quarantine(dir, fx.password, p4.id, 'QUARANTINE ' + p4.id) : null;
    record('C4 lock of a process that is merely not visible on this host is quarantined', 'executed', { pid: ghost, status: p4.locks[0]?.status, quarantined: q4?.quarantined }, !!q4 && q4.quarantined.includes('signers/state/0.json.lock'));

    // C5: reorged submission is terminal at the journal layer (and blocks all submits in workflow L117).
    let mined = true; const rpc = stubRpc(fx, { mined: () => mined });
    const s1 = await J.reconcile(jf, fx.trusted, rpc); mined = false;
    const s2 = await J.reconcile(jf, fx.trusted, rpc);
    let e5 = null; try { await J.broadcast(jf, fx.trusted, rpc, 'REBROADCAST ' + fx.hash); } catch (x) { e5 = x.message; }
    record('C5 receipt disappears -> reorged; exact-bytes rebroadcast refused; no other resolution path in code', 'executed', { first: s1.state, second: s2.state, rebroadcast: e5 }, s1.state === 'confirmed_local' && s2.state === 'reorged' && /reorg requires review/.test(e5));

    // C6: old-but-authentic vault (rolled back to before op 1 existed) while journal exists -> fail closed.
    const vf = path.join(dir, 'vault.json'), saved = fs.readFileSync(vf);
    D.atomic(vf, D.seal({ schema: 'Phil.PQ13.Coordinator.v1', enrollment: JSON.parse(fs.readFileSync(path.join(dir, 'metadata.json'))).enrollment, secrets: { devices: fx.devices }, operations: [] }, fx.password));
    const p6 = R.inspect(dir, fx.password);
    record('C6 rolled-back authentic vault + surviving journal is detected and blocks (safe stop)', 'executed', { issues: p6.issues.map(i => i.code) }, p6.issues.some(i => i.code === 'JOURNAL_UNVERIFIED'));
    fs.writeFileSync(vf, saved);

    // C7: paired rollback of signer state+witness to an older authentic revision passes offline checks.
    const before = { s: fs.readFileSync(sp.state), w: fs.readFileSync(sp.witness) };
    const t = Math.floor(Date.now() / 1000);
    const up = await S.updateCheckpoint(sp, fx.devices[0].password, fx.nextUpdate(7, t), t);
    const advanced = await S.inspect(sp, fx.devices[0].password);
    fs.writeFileSync(sp.state, before.s, { mode: 0o600 }); fs.writeFileSync(sp.witness, before.w, { mode: 0o600 });
    const rolled = await S.inspect(sp, fx.devices[0].password), p7 = R.inspect(dir, fx.password);
    record('C7 paired rollback of signer state+witness to an older authentic revision passes signer load and offline recovery checks', 'executed', { advancedTo: { revision: advanced.revision, block: advanced.block }, afterRestore: { revision: rolled.revision, block: rolled.block }, recoveryIssues: p7.issues.map(i => i.code) }, up.revision === 1 && rolled.revision === 0 && p7.issues.length === 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
    const out = path.join(__dirname, '../results'); fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'crash-locks.json'), JSON.stringify({ schema: 'Phil.ClaudeReview02.CrashLocks.v1', node: process.version, platform: process.platform + '/' + process.arch, results }, null, 2) + '\n');
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
