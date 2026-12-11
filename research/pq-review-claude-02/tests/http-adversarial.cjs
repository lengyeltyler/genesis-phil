// Claude review 02 — adversarial HTTP tests against research/pq-15/server.cjs routing.
// The wallet workflow is STUBBED (same technique as pq-15/http-fixture.cjs, extended to record
// calls). This is an availability/authorization-routing test only: no cryptographic or chain claim.
// Usage: node http-adversarial.cjs <research-dir>
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), net = require('node:net'), crypto = require('node:crypto');
const assert = require('node:assert/strict'), { fork } = require('node:child_process');
const R0 = path.resolve(process.argv[2] || path.join(__dirname, '../..'));
const D = require(path.join(R0, 'pq-13/storage.cjs'));
const results = [];
const record = (id, observed, ok) => { results.push({ id, kind: 'executed (stubbed workflow)', ok, observed }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ': ' + JSON.stringify(observed)); };

const fixture = `
const path=require('node:path');const [target,directory,chainFile,log]=process.argv.slice(2);
const fs=require('node:fs');const note=x=>fs.appendFileSync(log,JSON.stringify(x)+'\\n');
const workflow=require.resolve(${JSON.stringify(path.join(R0, 'pq-13/workflow.cjs'))});
let unlocked=false;
const lab={info:()=>({locked:!unlocked}),unlock:async p=>{note({call:'unlock'});unlocked=true;return {unlocked:true};},lock:async()=>{unlocked=false;return {locked:true};},
 list:()=>[],prepare:async k=>{note({call:'prepare',k});return {id:'1'};},review:async id=>({id,digest:'0x'+'ab'.repeat(32)}),
 sign:async(id,slot,ask)=>{const a=await ask('display','0x'+'ab'.repeat(32));note({call:'sign',slot,approval:a});return {id,signers:[slot]};},
 submit:async id=>{note({call:'submit',id});return {id,state:'submitted'};},reconcile:async id=>({id}),rebroadcast:async(id,a)=>({id}),close:async()=>{}};
require.cache[workflow]={id:workflow,filename:workflow,loaded:true,exports:{openLab:async()=>lab}};
process.on('unhandledRejection',e=>{note({unhandled:String(e&&e.code||e)});});
process.argv=[process.execPath,target,directory,chainFile];require(target);`;

function raw(port, bytes, { waitMs = 1500 } = {}) {
  return new Promise(resolve => {
    let text = ''; const s = net.connect(port, '127.0.0.1', () => s.write(bytes));
    s.on('data', b => text += b.toString('latin1')); s.on('error', () => resolve({ status: 'socket-error', text }));
    s.on('close', () => resolve({ status: Number((text.match(/^HTTP\/1\.1 (\d{3})/) || [])[1]) || 'closed', text }));
    setTimeout(() => { s.destroy(); }, waitMs);
  });
}
const req = (auth, body, extra = '') => {
  const b = Buffer.isBuffer(body) ? body : Buffer.from(body);
  return Buffer.concat([Buffer.from('POST /v1 HTTP/1.1\r\nHost: 127.0.0.1\r\n' + (auth === null ? '' : 'Authorization: ') , 'latin1'), auth === null ? Buffer.alloc(0) : Buffer.from(auth, 'latin1'), Buffer.from((auth === null ? '' : '\r\n') + extra + 'Content-Length: ' + b.length + '\r\nConnection: close\r\n\r\n', 'latin1'), b]);
};

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'phil-claude02-http-')), dir = path.join(root, 'session'), log = path.join(root, 'calls.log');
  fs.mkdirSync(dir, { mode: 0o700 }); D.atomic(path.join(dir, 'metadata.json'), {}); fs.writeFileSync(log, '');
  const chainFile = path.join(root, 'chain.json'); D.atomic(chainFile, { schema: 'Phil.PQ13.Chain.v1', port: 1, token: crypto.randomBytes(32).toString('hex') });
  const fx = path.join(root, 'fixture.cjs'); fs.writeFileSync(fx, fixture);
  const child = fork(fx, [path.join(R0, 'pq-15/server.cjs'), dir, chainFile, log], { stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
  let stderr = ''; child.stderr.on('data', b => stderr += b);
  const exited = new Promise(r => child.once('exit', (code, signal) => r({ code, signal })));
  try {
    const ready = await new Promise((res, rej) => { child.once('message', res); child.once('exit', () => rej(new Error('fixture exit ' + stderr))); });
    const conn = D.read(ready.file), good = 'Bearer ' + conn.token, sid = conn.sessionId, port = conn.port;
    const body = o => JSON.stringify({ sessionId: sid, ...o });

    // H1: random-byte authorization fuzz (Latin-1, excluding CR/LF/NUL) + structural variants.
    const statuses = {}; const rnd = crypto.createHash('sha256');
    for (let i = 0; i < 200; i++) {
      const len = [0, 1, 70, 71, 72, 135, 200][i % 7], bytes = Buffer.alloc(len);
      for (let j = 0; j < len; j++) { let b; do { b = crypto.randomInt(1, 256); } while (b === 10 || b === 13); bytes[j] = b; }
      const auth = (i % 3 === 0 ? 'Bearer ' : '') + bytes.toString('latin1');
      const r = await raw(port, req(auth, body({ action: 'info' })), { waitMs: 800 }); statuses[r.status] = (statuses[r.status] || 0) + 1;
    }
    const variants = [
      ['token with trailing space', good + ' '], ['token lowercase scheme', 'bearer ' + conn.token], ['token uppercase hex', 'Bearer ' + conn.token.toUpperCase()],
      ['token + NBSP', good + ' '], ['token prefix only', 'Bearer ' + conn.token.slice(0, 63)], ['64 x 0xff', 'Bearer ' + 'ÿ'.repeat(64)]
    ];
    for (const [name, a] of variants) { const r = await raw(port, req(a, body({ action: 'info' }))); statuses[name] = r.status; }
    // Note: trailing OWS is stripped by Node's parser (RFC 9110), so token+space IS the token (expected 200).
    // Duplicate Authorization headers: Node keeps the first and discards later ones (expected 200).
    const dup = await raw(port, req(good, body({ action: 'info' }), 'Authorization: Bearer ' + 'x'.repeat(64) + '\r\n'));
    statuses['duplicate Authorization (valid first)'] = dup.status;
    const okAuthAlive = (await raw(port, req(good, body({ action: 'info' })))).status;
    record('H1 malformed/fuzzed credentials never crash the service; only the exact token is accepted', { statuses, aliveAfter: okAuthAlive, childExit: child.exitCode }, child.exitCode === null && okAuthAlive === 200 && Object.entries(statuses).every(([k, v]) => /^[0-9]+$/.test(k) ? (k === '400' || k === '403') : (k === 'duplicate Authorization (valid first)' || k === 'token with trailing space') ? v === 200 : (v === 403 || v === 400)));

    // H2: malformed bodies with a VALID token.
    const bodies = { 'invalid JSON': '{', 'JSON null': 'null', 'JSON array': '[]', 'proto pollution': '{"__proto__":{"sessionId":"' + sid + '"},"action":"info"}', 'wrong session': JSON.stringify({ sessionId: 'x', action: 'info' }), 'unknown action': body({ action: 'nope' }), 'oversize 16385': Buffer.alloc(16385, 0x20), 'invalid UTF-8': Buffer.from([0x7b, 0xc3, 0x28, 0x7d]), 'stop wrong approval': body({ action: 'stop', approval: 'STOP x' }), 'sign bad slot': body({ action: 'sign', id: '1', slot: 1, approval: 'x' }), 'test action in non-test': body({ action: 'test-interrupt' }) };
    const bs = {}; for (const [k, b] of Object.entries(bodies)) bs[k] = (await raw(port, req(good, b))).status;
    const chunked = await raw(port, Buffer.from('POST /v1 HTTP/1.1\r\nHost: x\r\nAuthorization: ' + good + '\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n4000\r\n' + ' '.repeat(16384) + '\r\n4000\r\n' + ' '.repeat(16384) + '\r\n0\r\n\r\n'));
    bs['chunked 32 KiB'] = chunked.status;
    const half = await new Promise(r => { const s = net.connect(port, '127.0.0.1', () => { s.write(req(good, body({ action: 'info' })).subarray(0, 120)); setTimeout(() => { s.destroy(); r('reset-mid-request'); }, 200); }); s.on('error', () => {}); });
    bs['client reset mid-headers'] = half;
    const alive2 = (await raw(port, req(good, body({ action: 'info' })))).status;
    record('H2 malformed bodies with a valid token are rejected without crashing', { statuses: bs, aliveAfter: alive2, childExit: child.exitCode }, child.exitCode === null && alive2 === 200 && Object.entries(bs).filter(([k]) => k !== 'client reset mid-headers').every(([, v]) => v === 400 || v === 413 || v === 'closed' || v === 'socket-error'));

    // H3: a bearer-token holder can drive the whole flow; the human-approval string is computable.
    const flow = [];
    for (const a of [{ action: 'unlock', password: 'x'.repeat(16) }, { action: 'prepare', kind: 'eth' }, { action: 'review', id: '1' }]) flow.push((await raw(port, req(good, body(a)))).status);
    const digest = '0x' + 'ab'.repeat(32);
    for (const slot of [0, 2]) flow.push((await raw(port, req(good, body({ action: 'sign', id: '1', slot, approval: 'APPROVE ' + digest })))).status);
    flow.push((await raw(port, req(good, body({ action: 'submit', id: '1', approval: 'SUBMIT 1' })))).status);
    const calls = fs.readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse);
    record('H3 one token (read from connection.json) drives prepare→both signers→submit with machine-computed approvals', { httpStatuses: flow, workflowCalls: calls.map(c => c.call + (c.slot !== undefined ? ':' + c.slot : '')), approvalsPassedThrough: calls.filter(c => c.call === 'sign').map(c => c.approval.slice(0, 16) + '…') }, flow.every(s => s === 200) && calls.filter(c => c.call === 'sign').length === 2);

    const unhandled = calls.filter(c => c.unhandled);
    const stop = (await raw(port, req(good, body({ action: 'stop', approval: 'STOP ' + sid })))).status; const ex = await exited;
    record('H4 no unhandled rejections; clean stop releases service lock', { unhandled, stop, exit: ex, serviceLockLeft: fs.existsSync(path.join(dir, 'service.lock')) }, unhandled.length === 0 && stop === 200 && !fs.existsSync(path.join(dir, 'service.lock')));
  } finally {
    if (child.exitCode === null && child.signalCode === null) { child.kill(); await exited; }
    fs.rmSync(root, { recursive: true, force: true });
    const out = path.join(__dirname, '../results'); fs.mkdirSync(out, { recursive: true });
    fs.writeFileSync(path.join(out, 'http-adversarial.json'), JSON.stringify({ schema: 'Phil.ClaudeReview02.Http.v1', scope: 'Actual pq-15/server.cjs routing; workflow stubbed; no crypto/chain claim.', node: process.version, results }, null, 2) + '\n');
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
