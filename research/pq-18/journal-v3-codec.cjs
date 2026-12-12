'use strict';
// Research only. No store, stage, registration, scanner or export operations.
const assert = require('node:assert/strict');
const { isDeepStrictEqual: same } = require('node:util');
const B = require('./exact-bytes.cjs');
const E = require('./journal-v3-envelope.cjs');
const I = require('./inclusion-journal.cjs');

const RECORD = 'Phil.PQ18.SealedJournalRecord.v3';
const MAX_REVISION = 64;

function exact(value, fields) {
  assert(value && typeof value === 'object' && !Array.isArray(value));
  assert.deepEqual(Object.keys(value).sort(), fields.split(' ').sort());
}
function hash(value) {
  assert(typeof value === 'string' && /^[0-9a-f]{64}$/.test(value), 'invalid digest or ID');
}
function checkContext({scope, storeId, password}) {
  exact(scope, 'sourceSessionId authorityStoreId operationId binding');
  hash(scope.sourceSessionId);
  hash(scope.authorityStoreId);
  hash(storeId);
  assert(typeof scope.operationId === 'string' && /^[1-9][0-9]{0,4}$/.test(scope.operationId)
    && Number(scope.operationId) <= 10000);
  assert.equal(scope.binding.chainId, '31337');
  assert(typeof password === 'string' && password.length >= 16 && password.length <= 1024);
}

// Never share the backing ArrayBuffer, even through Node's small-buffer pool.
function capture(input) {
  assert(Buffer.isBuffer(input) && input.length > 0 && input.length <= B.MAX_BYTES, 'record size/type');
  const owned = Buffer.alloc(input.length);
  owned.set(input);
  return Object.freeze({
    get bytes() { return Buffer.from(owned); },
    digest: B.digest(owned),
    base64: B.encode(owned)
  });
}

function validate(r, context) {
  exact(r, 'schema scope storeId revision previousHash ancestorEnvelopeHashes journal');
  assert.equal(r.schema, RECORD);
  assert.equal(r.storeId, context.storeId);
  assert.deepEqual(r.scope, context.scope);
  const a = r.ancestorEnvelopeHashes;
  assert(Number.isSafeInteger(r.revision) && r.revision >= 1 && r.revision <= MAX_REVISION, 'revision');
  assert(Array.isArray(a) && a.length === r.revision - 1, 'history length');
  for (const entry of a) hash(entry);
  assert.equal(new Set(a).size, a.length, 'duplicate ancestor');
  assert.equal(r.previousHash, a.length ? a.at(-1) : null, 'previous hash');
  I.validate(r.journal, context.scope.binding);
}

function read(input, context) {
  checkContext(context);
  const image = capture(input);
  const record = E.unseal(E.RECORD, image.bytes, context);
  validate(record, context);
  return {image, record};
}

function create(context, journal, history) {
  const r = {schema:RECORD, scope:context.scope, storeId:context.storeId,
    revision:history.length + 1, previousHash:history.at(-1) ?? null,
    ancestorEnvelopeHashes:history, journal};
  validate(r, context);
  return capture(E.seal(E.RECORD, r, context));
}

function begin(context, legacy) {
  checkContext(context);
  return create(context, I.begin(legacy, context.scope.binding), []);
}
function advance(input, context, evidence) {
  const {image, record} = read(input, context);
  const journal = I.advance(record.journal, evidence);
  if (same(journal, record.journal)) return image;
  assert(record.revision < MAX_REVISION, 'revision capacity');
  return create(context, journal, [...record.ancestorEnvelopeHashes, image.digest]);
}

function original(a, b) {
  for (const k of ['binding','raw','hash','data','method','request','digest'])
    assert(same(a.journal[k], b.journal[k]), 'original transaction changed');
}
function ancestor(older, newer) {
  const a = older.record, b = newer.record;
  const history = b.ancestorEnvelopeHashes;
  return history[a.revision - 1] === older.image.digest
    && a.ancestorEnvelopeHashes.every((h, i) => history[i] === h)
    && (!a.journal.lastInclusion || !!b.journal.lastInclusion);
}
function verifyAdjacent(a, b) {
  original(a.record, b.record);
  assert.equal(b.record.revision, a.record.revision + 1, 'nonconsecutive revision');
  assert(ancestor(a, b), 'history or retained inclusion lost');
  assert(!same(a.record.journal, b.record.journal), 'reseal only');
  return true;
}

function checkTransition(before, after, context) {
  return verifyAdjacent(read(before, context), read(after, context));
}

// Informational only. Never upgrade a failed adjacent proof to a longer-gap match.
function relationToChild(child, current, context) {
  let a, b;
  try {
    a = read(child, context);
    b = read(current, context);
  } catch {
    return 'unauthenticated';
  }
  const gap = b.record.revision - a.record.revision;
  try {
    if (gap === 1) {
      verifyAdjacent(a, b);
      return 'adjacent_descendant_of_after';
    }
    original(a.record, b.record);
    if (gap > 1 && ancestor(a, b)) return 'endpoint_consistent_descendant';
    if (gap < -1 && ancestor(b, a)) return 'endpoint_consistent_older';
    if (gap === -1) {
      verifyAdjacent(b, a);
      return 'adjacent_parent_of_after';
    }
    if (gap === 0 && a.image.bytes.equals(b.image.bytes)) return 'after';
  } catch {
    return 'diverged';
  }
  return 'diverged';
}

function classify(current, snapshot, context) {
  try {
    const a = read(current, context);
    if (snapshot === null) return 'missing';
    const b = read(snapshot, context);
    original(a.record, b.record);
    if (a.record.revision === b.record.revision)
      return a.image.bytes.equals(b.image.bytes) ? 'current' : 'snapshot_diverged';
    // Adjacent identical journals cannot represent a permitted advance.
    // More distant revisions can legitimately revisit an earlier state.
    if (Math.abs(a.record.revision - b.record.revision) === 1 && same(a.record.journal, b.record.journal))
      return 'snapshot_diverged';
    if (a.record.revision > b.record.revision)
      return ancestor(b, a) ? 'export_pending' : 'snapshot_diverged';
    return ancestor(a, b) ? 'snapshot_ahead' : 'snapshot_diverged';
  } catch {
    return 'foreign_or_invalid';
  }
}

module.exports = Object.freeze({RECORD, begin, advance, checkTransition, classify, relationToChild});
