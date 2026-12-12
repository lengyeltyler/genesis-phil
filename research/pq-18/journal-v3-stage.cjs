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
function verifiedPair(input, context, requiredParent) {
  assert(Buffer.isBuffer(input) && input.length > 0 && input.length <= E.STAGE_BYTES, 'stage capacity');
  const stage = E.unseal(E.STAGE,Buffer.from(input),context);
  const before = copy(B.decode(stage.before)), after = copy(B.decode(stage.after));
  if (requiredParent) assert(before.equals(requiredParent), 'stage parent mismatch');
  C.checkTransition(before,after,context);
  return {before,after};
}
function decode(input, current, context) {
  const {before,after} = verifiedPair(input,context,copy(current));
  return Object.freeze({
    get before() { return Buffer.from(before); },
    get after() { return Buffer.from(after); }
  });
}
// Diagnostic labels only. Validate the entire pair even if current is missing
// or matches the proposed child. Never infer successful installation by revision.
function assessInstall(input, current, context) {
  const observed = Buffer.isBuffer(current) && current.length > 0 && current.length <= B.MAX_BYTES
    ? copy(current) : null;
  let pair;
  try {
    pair = verifiedPair(input,context);
  } catch {
    return 'invalid_stage';
  }
  if (observed?.equals(pair.before)) return 'roll_forward_eligible';
  if (observed?.equals(pair.after)) return 'already_installed_clear_stage';
  return 'foreign_preserve';
}
module.exports = Object.freeze({build,decode,assessInstall});
