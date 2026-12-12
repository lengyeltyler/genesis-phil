'use strict';
// In-memory experiment. No installation, crash recovery or export authority.
const assert = require('node:assert/strict');
const B = require('./exact-bytes.cjs');
const E = require('./journal-v3-envelope.cjs');
const C = require('./journal-v3-codec.cjs');

function copy(bytes) {
  assert(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= B.MAX_BYTES, 'record capacity');
  const owned = Buffer.alloc(bytes.length);
  owned.set(bytes);
  return owned;
}
function build(current, proposed, context) {
  const before = copy(current), after = copy(proposed);
  C.checkTransition(before,after,context);
  return E.seal(E.STAGE,{before:B.encode(before),after:B.encode(after)},context);
}
function decode(input, current, context) {
  const parent = copy(current);
  assert(Buffer.isBuffer(input) && input.length > 0 && input.length <= E.STAGE_BYTES, 'stage capacity');
  const stage = E.unseal(E.STAGE,Buffer.from(input),context);
  const before = copy(B.decode(stage.before)), after = copy(B.decode(stage.after));
  assert(before.equals(parent), 'stage parent mismatch');
  C.checkTransition(before,after,context);
  return Object.freeze({
    get before() { return Buffer.from(before); },
    get after() { return Buffer.from(after); }
  });
}
module.exports = Object.freeze({build,decode});
