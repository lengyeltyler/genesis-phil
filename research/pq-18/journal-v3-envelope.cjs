'use strict';
// Low-level research framing only. Callers must validate the decrypted content.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const {canonical} = require('./signer-codec.cjs');
const B = require('./exact-bytes.cjs');

const RECORD = 'Phil.PQ18.SealedJournal.v3';
const STAGE = 'Phil.PQ18.SealedJournalStage.v3';
const DOMAIN = 'Phil.PQ18.Encrypted.v3';
const outer = ['schema','encrypted'];
const inner = ['schema','salt','iv','tag','ciphertext'];
const wire = value => Buffer.from(JSON.stringify(value));
function overhead(schema) {
  return wire({schema, encrypted:{schema:DOMAIN, salt:'0'.repeat(32), iv:'0'.repeat(24),
    tag:'0'.repeat(32), ciphertext:''}}).length;
}
const RECORD_PLAIN = Math.floor((B.MAX_BYTES - overhead(RECORD)) / 2);
const STAGE_PLAIN = wire({before:'',after:''}).length + 8 * Math.ceil(B.MAX_BYTES / 3);
const STAGE_BYTES = overhead(STAGE) + 2 * STAGE_PLAIN;
assert(STAGE_BYTES <= 3 * 1024 * 1024);

function limits(type) {
  assert(type === RECORD || type === STAGE, 'unknown envelope type');
  return type === RECORD ? [RECORD_PLAIN,B.MAX_BYTES] : [STAGE_PLAIN,STAGE_BYTES];
}
function aad(type, {scope, storeId, password}) {
  assert(typeof password === 'string' && password.length >= 16 && password.length <= 1024);
  assert(typeof storeId === 'string' && /^[0-9a-f]{64}$/.test(storeId));
  return wire([DOMAIN,type,B.digest(Buffer.from(canonical(scope))),storeId]);
}
function derive(password, salt) {
  return crypto.scryptSync(password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
}
function seal(type, value, context) {
  const [maxPlain,maxWire] = limits(type);
  const domain = aad(type,context);
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
  const plain = wire(value);
  let key;
  try {
    assert(plain.length <= maxPlain, 'plaintext capacity');
    key = derive(context.password,salt);
    const cipher = crypto.createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(domain);
    const ciphertext = Buffer.concat([cipher.update(plain),cipher.final()]).toString('hex');
    const bytes = wire({schema:type,encrypted:{schema:DOMAIN,salt:salt.toString('hex'),
      iv:iv.toString('hex'), tag:cipher.getAuthTag().toString('hex'), ciphertext}});
    assert(bytes.length <= maxWire, 'envelope capacity');
    return bytes;
  } finally {
    key?.fill(0);
    plain.fill(0);
  }
}
function fields(value, names) {
  assert(value && typeof value === 'object' && !Array.isArray(value));
  assert.deepEqual(Object.keys(value).sort(), [...names].sort());
}
function unseal(type, bytes, context) {
  const [maxPlain,maxWire] = limits(type);
  assert(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= maxWire, 'envelope capacity');
  const text = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
  // All accepted keys and values are literal ASCII and contain no colons.
  const count = outer.length + inner.length;
  assert(!text.includes('\\') && text.split(':',count+2).length === count+1, 'ambiguous envelope');
  const envelope = JSON.parse(text);
  fields(envelope,outer);
  assert.equal(envelope.schema,type);
  const e = envelope.encrypted;
  fields(e,inner);
  assert.equal(e.schema,DOMAIN);
  for (const [name,size] of [['salt',32],['iv',24],['tag',32],['ciphertext',null]]) {
    const h = e[name];
    assert(typeof h === 'string' && (size ? h.length === size :
      h.length > 0 && h.length <= maxPlain*2 && h.length%2 === 0) && /^[0-9a-f]+$/.test(h),'hex encoding');
  }
  const domain = aad(type,context);
  const key = derive(context.password,Buffer.from(e.salt,'hex'));
  let plain;
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(e.iv,'hex'));
    decipher.setAAD(domain);
    decipher.setAuthTag(Buffer.from(e.tag,'hex'));
    plain = decipher.update(Buffer.from(e.ciphertext,'hex'));
    assert.equal(decipher.final().length,0);
    const json = new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(plain);
    const value = JSON.parse(json);
    if (type === STAGE) {
      fields(value,['before','after']);
      assert(typeof value.before === 'string' && typeof value.after === 'string');
      assert(json === JSON.stringify({before:value.before,after:value.after}), 'stage framing');
    }
    return value;
  } finally {
    key.fill(0);
    plain?.fill(0);
  }
}
module.exports = Object.freeze({DOMAIN,RECORD,STAGE,RECORD_PLAIN,STAGE_PLAIN,STAGE_BYTES,seal,unseal});
