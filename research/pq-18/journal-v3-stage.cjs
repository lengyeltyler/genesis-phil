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
function observation(value) {
  return Buffer.isBuffer(value) && value.length > 0 && value.length <= B.MAX_BYTES
    ? copy(value) : null;
}
function currentMatch(pair, observed) {
  if (observed?.equals(pair.before)) return 'roll_forward_eligible';
  if (observed?.equals(pair.after)) return 'already_installed_clear_stage';
  return 'foreign_preserve';
}
// Original two-image assessment stays string-only and does not inspect temp state.
function assessInstall(input, current, context) {
  const observed = observation(current);
  try {
    return currentMatch(verifiedPair(input,context), observed);
  } catch {
    return 'invalid_stage';
  }
}

// Only explicit null means confirmed temp absence. A read error must preserve.
// Match exact bytes before adding any informational history diagnostics.
function assessWithTemp(input, current, temp, context) {
  const observed = observation(current), temporary = observation(temp);
  let pair;
  try {
    pair = verifiedPair(input,context);
  } catch {
    return Object.freeze({label:'invalid_stage',currentRelation:'unchecked',tempRelation:'unchecked'});
  }
  const tempRelation = temp === null ? 'absent'
    : temporary?.equals(pair.after) ? 'after' : 'inconsistent';
  const match = currentMatch(pair,observed);
  const label = tempRelation === 'inconsistent' ? 'foreign_preserve' : match;

  let currentRelation;
  if (match === 'roll_forward_eligible') currentRelation = 'before';
  else if (match === 'already_installed_clear_stage') currentRelation = 'after';
  else if (current === null) currentRelation = 'missing';
  else if (!observed) currentRelation = 'unreadable';
  else currentRelation = C.relationToChild(pair.after,observed,context);
  return Object.freeze({label,currentRelation,tempRelation});
}
module.exports = Object.freeze({build,decode,assessInstall,assessWithTemp});
