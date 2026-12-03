// Independent relying-party demo. All state is per-process and per-enrolled account.
const { randomBytes, createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, writeFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

function temporary(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'phil-signin-'));
  try { return fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
}
function openssl(args, input) {
  return execFileSync('openssl', args, { input, stdio: ['pipe', 'pipe', 'pipe'] });
}
function keyPair() {
  const privateKey = openssl(['genpkey', '-algorithm', 'ML-DSA-44']);
  const publicKey = openssl(['pkey', '-pubout', '-outform', 'DER'], privateKey);
  return { publicKey, sign: message => temporary(dir => {
    const path = join(dir, 'private.pem');
    writeFileSync(path, privateKey, { mode: 0o600 });
    const input = join(dir, 'message');
    writeFileSync(input, message);
    return openssl(['pkeyutl', '-sign', '-rawin', '-inkey', path, '-in', input]);
  }) };
}
function keyHash(key) {
  // RFC 9881 id-ml-dsa-44 SPKI, absent parameters, 1312 key bytes.
  const prefix = Buffer.from('30820532300b06096086480165030403110382052100', 'hex');
  if (key.length !== prefix.length + 1312 || !key.subarray(0, prefix.length).equals(prefix)) {
    throw new Error('Expected ML-DSA-44 public key');
  }
  return '0x' + createHash('sha256').update(key).digest('hex');
}
function check(key, message, signature) {
  if (!Buffer.isBuffer(signature) || signature.length !== 2420) return false;
  return temporary(dir => {
    const pub = join(dir, 'public.der'), sig = join(dir, 'signature');
    writeFileSync(pub, key); writeFileSync(sig, signature);
    const input = join(dir, 'message');
    writeFileSync(input, message);
    try {
      openssl(['pkeyutl', '-verify', '-rawin', '-pubin', '-keyform', 'DER',
        '-inkey', pub, '-sigfile', sig, '-in', input]);
      return true;
    } catch { return false; }
  });
}
function relyingParty({ origin, chainId, account, collection, token, rootHash, publicKey, now = Date.now }) {
  if (keyHash(publicKey) !== rootHash) throw new Error('Enrollment key mismatch');
  let current = Buffer.from(publicKey), epoch = 0;
  const pending = new Map();
  function issue(action, nextKey) {
    if (!['signin', 'rotate'].includes(action)) throw new Error('Unknown purpose');
    const nonce = randomBytes(32).toString('hex');
    const expires = now() + 60_000;
    for (const [id, item] of pending) if (item.expires <= now()) pending.delete(id);
    const nextHash = action === 'rotate' ? keyHash(nextKey) : null;
    const message = Buffer.from(JSON.stringify(['phil/research/v1', origin, String(chainId),
      account, collection, String(token), epoch, action, nextHash, nonce, expires]));
    pending.set(nonce, { action, expires, message, nextKey: nextHash && Buffer.from(nextKey) });
    return { nonce, message: Buffer.from(message) };
  }
  function finish(action, nonce, signature, nextSignature) {
    const entry = pending.get(nonce);
    if (!entry || entry.action !== action || now() >= entry.expires || !check(current, entry.message, signature)) return false;
    if (action === 'rotate') {
      if (!check(entry.nextKey, entry.message, nextSignature)) return false;
      current = entry.nextKey;
      epoch++;
      pending.clear();
    } else pending.delete(nonce);
    return true;
  }
  return { issue, finish };
}
module.exports = { keyPair, keyHash, relyingParty };
