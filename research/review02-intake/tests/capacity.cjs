// Claude review 02 — lifetime capacity of the coordinator vault and signer state.
// Executed with the project's own storage module (vault) and the signer's exact plaintext/sealing
// layout (signer). No chain. Usage: node capacity.cjs <research-dir>
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const R0 = path.resolve(process.argv[2] || path.join(__dirname, '../..'));
const D = require(path.join(R0, 'pq-13/storage.cjs'));
const hex = n => '0x' + crypto.randomBytes(n).toString('hex'), out = {};
const sig = () => hex(7856), digest = () => hex(32);
const request = { epoch: '0', nonce: '0', validAfter: '1800000000', validUntil: '1800000600', asset: '0x' + '0'.repeat(40), recipient: hex(20), amount: '1000', feeRecipient: hex(20), fee: '10', assetGas: '200000', feeGas: '50000' };

// 1) Coordinator vault: operations are never pruned; each submitted transfer carries two signatures.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'phil-claude02-cap-')); fs.chmodSync(dir, 0o700);
try {
  const password = crypto.randomBytes(24).toString('hex'), file = path.join(dir, 'vault.json');
  const secrets = { publisherSecret: hex(64), publisherPublic: hex(32), relayKey: hex(32), devices: [{ slot: 0, password: hex(32) }, { slot: 2, password: hex(32) }] };
  let n = 0, lastOk = 0, err = null;
  for (n = 1; n <= 200; n++) {
    const operations = Array.from({ length: n }, (_, i) => ({ id: String(i + 1), kind: 'transfer', state: 'confirmed_local', request: { ...request, nonce: String(i) }, signatures: [[0, sig()], [2, sig()]], digest: digest(), display: 'x'.repeat(1800), context: 'Phil.PQ.Transfer.v1', hash: digest(), journal: '/abs/session/journal/' + (i + 1) + '.json', data: hex(16500) }));
    D.atomic(file, D.seal({ schema: 'Phil.PQ13.Coordinator.v1', enrollment: {}, secrets, operations }, password));
    try { D.read(file); lastOk = n; } catch (x) { err = x.message; break; }
  }
  out.vault = { lastReadableOperations: lastOk, firstFailure: n, error: err, bytesAtFailure: fs.statSync(file).size, limit: 4 * 1024 * 1024, note: 'D.read 4 MiB cap; unlock reads the vault first, so the session can no longer be unlocked' };
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

// 2) Signer state: intents are never pruned; each cached response holds a 7,856-byte signature.
// Plaintext layout copied from pq-09/signer.cjs signOperation(); sealed file stores ciphertext as hex.
const intent = () => ({ digest: digest(), response: { schema: 'Phil.PQ09.SignatureResponse.v1', account: hex(20), publicKey: hex(32), slot: 0, digest: digest(), context: 'Phil.PQ.Transfer.v1', signature: sig() } });
const base = { schema: 'Phil.PQ09.LabState.v1', id: hex(16).slice(2), revision: 0, publicKey: hex(32), secretKey: hex(64), publisherKey: hex(32), enrollment: { account: hex(20) }, anchor: { schema: 'Phil.PQ07.TrustedLabAnchor.v1', checkpoint: {}, policy: {}, enrollment: {} }, intents: {} };
const sealedSize = state => { const plain = Buffer.from(JSON.stringify(state)); return JSON.stringify({ schema: 'Phil.PQ09.EncryptedLabSigner.v1', kdf: { name: 'scrypt', N: 32768, r: 8, p: 1 }, salt: 'a'.repeat(32), iv: 'b'.repeat(24), ciphertext: 'c'.repeat(plain.length * 2), tag: 'd'.repeat(32) }).length; };
let k = 0; const st = JSON.parse(JSON.stringify(base));
while (sealedSize(st) <= 2 * 1024 * 1024) { st.intents['transfer:0:' + k] = intent(); k++; }
out.signer = { lastStorableIntents: k - 1, perIntentSealedBytes: Math.round((sealedSize(st) - sealedSize(base)) / k), limit: 2 * 1024 * 1024, note: 'signer store() refuses >2 MiB ("signer state capacity"); every signature (transfer or revocation) adds one intent' };
console.log(JSON.stringify(out, null, 2));
const res = path.join(__dirname, '../results'); fs.mkdirSync(res, { recursive: true });
fs.writeFileSync(path.join(res, 'capacity.json'), JSON.stringify({ schema: 'Phil.ClaudeReview02.Capacity.v1', node: process.version, ...out }, null, 2) + '\n');
