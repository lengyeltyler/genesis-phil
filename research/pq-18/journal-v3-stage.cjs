'use strict';
// In-memory experiment. No installation, crash recovery or export authority.
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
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
  if (value === null) return null;
  return Buffer.isBuffer(value) && value.length > 0 && value.length <= B.MAX_BYTES
    ? copy(value) : undefined;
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
  return describe(pair,observed,temporary,context);
}
function describe(pair,observed,temporary,context) {
  const tempRelation = temporary === null ? 'absent'
    : temporary?.equals(pair.after) ? 'after' : 'inconsistent';
  const match = currentMatch(pair,observed);
  const label = tempRelation === 'inconsistent' ? 'foreign_preserve' : match;

  let currentRelation;
  if (match === 'roll_forward_eligible') currentRelation = 'before';
  else if (match === 'already_installed_clear_stage') currentRelation = 'after';
  else if (observed === null) currentRelation = 'missing';
  else if (!observed?.length) currentRelation = 'unreadable';
  else currentRelation = C.relationToChild(pair.after,observed,context);
  return Object.freeze({label,currentRelation,tempRelation});
}

// A present zero-length file has its own digest. Never coerce read failures
// to absence. Stage bytes can exceed the record-only exact-bytes limit.
const limits = {stage:E.STAGE_BYTES,current:B.MAX_BYTES,temp:B.MAX_BYTES};
function unavailable(stage,current,temp) {
  return Object.entries({stage,current,temp}).filter(([name,value]) =>
    value !== null && (!Buffer.isBuffer(value) || value.length > limits[name])
  ).map(([name]) => name);
}
function capture(value) {
  if (value === null) return null;
  const bytes = Buffer.alloc(value.length);
  bytes.set(value);
  return bytes;
}
function digest(bytes) {
  return bytes === null ? null : createHash('sha256').update(bytes).digest('hex');
}
function snapshotEvidence(input,current,temp,context) {
  assert.equal(unavailable(input,current,temp).length,0,'bounded Buffers or explicit null required');
  const stage = capture(input), observed = capture(current), temporary = capture(temp);
  const hashes = {stage:digest(stage),current:digest(observed),temp:digest(temporary)};
  let pair;
  try {
    pair = verifiedPair(stage,context);
  } catch {
    // No authenticated images, so even an identical failure cannot pass recheck.
    return Object.freeze({label:'invalid_stage',currentRelation:'unchecked',tempRelation:'unchecked',
      digests:Object.freeze({...hashes,before:null,after:null})});
  }
  const result = describe(pair,observed,temporary,context);
  return Object.freeze({...result,digests:Object.freeze({...hashes,
    before:B.digest(pair.before),after:B.digest(pair.after)})});
}
function comparison(changed) {
  return Object.freeze({status:changed.length ? 'stale' : 'unchanged',changed:Object.freeze(changed)});
}
function recheck(review,input,current,temp,context) {
  const failures = unavailable(input,current,temp);
  if (failures.length) return comparison(failures);
  const fresh = snapshotEvidence(input,current,temp,context);
  const changed = [];
  for (const name of Object.keys(fresh.digests)) {
    if (review?.digests?.[name] !== fresh.digests[name]) changed.push(name);
  }
  for (const name of ['label','currentRelation','tempRelation']) {
    if (review?.[name] !== fresh[name]) changed.push(name);
  }
  if (fresh.label === 'invalid_stage' && !changed.length) changed.push('invalid_stage');
  return comparison(changed);
}
module.exports = Object.freeze({build,decode,assessInstall,assessWithTemp,snapshotEvidence,recheck});
