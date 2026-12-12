'use strict';
// Disposable synthetic chain, placeholder inner signatures. No wallet or stage.
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const crypto = require('node:crypto');
const C = require('./journal-v3-codec.cjs'), B = require('./exact-bytes.cjs');
const E = require('./journal-v3-envelope.cjs');
const {create} = require('./assembler-fixtures.cjs'), {collect} = require('./observe.cjs');
const checks = [];
function test(name, fn) { fn(); checks.push(name); console.log('PASS', name); }
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const wire = x => Buffer.from(JSON.stringify(x));

async function run(root) {
  const f = await create(root), {password, journal, source} = f;
  const scope = {sourceSessionId:f.binding.sessionId, authorityStoreId:'a'.repeat(64),
    operationId:'1', binding:f.binding.trusted};
  const context = {password, scope, storeId:crypto.randomBytes(32).toString('hex')};
  const trusted = {...scope.binding, enrollment:f.binding.enrollment};
  const operation = {hash:journal.hash, digest:journal.digest, relay:trusted.relay,
    relayNonce:'4', data:journal.data, method:'transfer', request:journal.request};
  Object.assign(source.operation, operation);
  const unpack = raw => E.unseal(E.RECORD,raw,context);
  // Only this fixture can fabricate authenticated malformed records.
  const pack = r => E.seal(E.RECORD,r,context);
  const classify = (a,b) => C.classify(a,b,context);
  const transition = (a,b) => C.checkTransition(a,b,context);
  async function evidence(last) {
    const observation = await collect({rpc:source.rpc, trusted, operation,
      signerCheckpoints:source.signerCheckpoints, now:'1000',
      previousInclusion:last ? {number:last.number, hash:last.hash} : null});
    return {trusted, observation};
  }
  const first = C.begin(context,journal), one = first.bytes, r1 = unpack(one);
  test('revision 1 has no parent', () => {
    assert.equal(r1.revision,1); assert.deepEqual(r1.ancestorEnvelopeHashes,[]);
    assert.equal(r1.previousHash,null); assert.equal(classify(one,one),'current');
  });
  const input = Buffer.concat([one,Buffer.from('\n')]), saved = Buffer.from(input);
  const noop = C.advance(input,context,await evidence(null));
  test('no-op keeps private bytes despite caller and returned buffer mutation', () => {
    input.fill(0); noop.bytes.fill(0); assert(Object.isFrozen(noop));
    assert.deepEqual(noop.bytes,saved); assert.equal(noop.digest,sha(saved));
    assert.deepEqual(B.decode(noop.base64),saved);
  });
  const {schema,encrypted} = JSON.parse(one);
  for (const [name,bytes] of [['newline',saved],['order',wire({encrypted,schema})],
    ['space',Buffer.concat([Buffer.from(' '),one])]]) {
    test(name+' changes same revision identity',()=>assert.equal(classify(one,bytes),'snapshot_diverged'));
  }

  // Build all 63 links with actual collector observations over a synthetic provider.
  const chain = [null,saved], history = [];
  let last = null, included;
  for (let i=2; i<=64; i++) {
    if (i%2===0) source.include(1);
    else { source.tx=null; source.receipt=null; }
    const prior = chain[i-1], next = C.advance(prior,context,await evidence(last));
    history.push(sha(prior));
    const record = unpack(next.bytes);
    assert.equal(record.revision,i);
    assert.deepEqual(record.ancestorEnvelopeHashes,history);
    assert.equal(record.previousHash,history.at(-1));
    assert.equal(next.digest,sha(next.bytes));
    assert.deepEqual(B.decode(next.base64),next.bytes);
    chain.push(next.bytes); last=record.journal.lastInclusion;
    if (i===2) included=record;
  }
  const [,a,b,c,d] = chain, end = chain[64];
  test('collector chain to revision 64 preserves all 63 raw hashes',()=>assert(transition(chain[63],end)));
  test('exact parent including final newline required',()=>{
    assert(transition(a,b)); assert.throws(()=>transition(one,b));
    assert.equal(classify(b,one),'snapshot_diverged');
  });
  test('genuine distant ancestor in both directions',()=>{
    assert.equal(classify(end,a),'export_pending'); assert.equal(classify(a,end),'snapshot_ahead');
    assert.equal(classify(end,end),'current'); assert.throws(()=>transition(a,end));
  });
  const unchanged = await evidence(last);
  test('unchanged at cap returns original bytes',()=>assert.deepEqual(C.advance(end,context,unchanged).bytes,end));
  source.tx=null; source.receipt=null;
  const changed = await evidence(last);
  test('changed at cap refuses revision 65',()=>assert.throws(()=>C.advance(end,context,changed),/capacity/));
  const fork = pack(included);
  test('same-revision reseal cannot advance',()=>{
    assert.equal(classify(b,fork),'snapshot_diverged'); assert.throws(()=>transition(b,fork));
  });
  test('forked older and newer records diverge',()=>{
    assert.equal(classify(c,fork),'snapshot_diverged'); assert.equal(classify(fork,c),'snapshot_diverged');
  });
  const fourth = unpack(d), [x,y,z] = fourth.ancestorEnvelopeHashes;
  const reordered = pack({...fourth,ancestorEnvelopeHashes:[y,x,z]});
  test('matching immediate digest cannot mask reordered prefix',()=>{
    assert.throws(()=>transition(c,reordered)); assert.equal(classify(c,reordered),'snapshot_diverged');
    assert.equal(classify(reordered,c),'snapshot_diverged');
  });
  test('valid parent link cannot discard retained inclusion',()=>{
    const lost = pack({...fourth,journal:r1.journal});
    assert.throws(()=>transition(c,lost)); assert.equal(classify(lost,c),'snapshot_diverged');
  });
  test('higher revision with identical journal is reseal-only',()=>{
    const reseal=pack({...included,journal:r1.journal});
    assert.throws(()=>transition(a,reseal),/reseal only/);
    assert.equal(classify(a,reseal),'snapshot_diverged');
  });
  const alternate = await f.journalWithSlots([0,1]);
  test('individually valid different transaction cannot extend this history',()=>{
    const other = unpack(C.begin(context,alternate).bytes);
    const changedTx = pack({...included,journal:other.journal});
    assert.equal(classify(changedTx,changedTx),'current');
    assert.equal(classify(a,changedTx),'foreign_or_invalid');
    assert.throws(()=>transition(a,changedTx),/original transaction/);
  });
  test('no-op state can recur after a real intervening change',()=>{
    assert.equal(classify(d,b),'export_pending');
    assert.equal(classify(b,d),'snapshot_ahead');
  });
  for (const [name,patch] of Object.entries({
    removed:{ancestorEnvelopeHashes:[x,z]}, extra:{ancestorEnvelopeHashes:[x,y,z,sha(d)]},
    duplicate:{ancestorEnvelopeHashes:[x,x,z]}, hole:{ancestorEnvelopeHashes:[x,null,z]},
    uppercase:{ancestorEnvelopeHashes:['A'.repeat(64),y,z]}, short:{ancestorEnvelopeHashes:['a',y,z]},
    previous:{previousHash:x}, zero:{revision:0}, fractional:{revision:3.5},
    overflow:{revision:65,ancestorEnvelopeHashes:[...history,sha(end)],previousHash:sha(end)},
    scope:{scope:{...scope,operationId:'2'}}, identity:{storeId:'b'.repeat(64)},
    legacy:{schema:'Phil.PQ18.SealedJournalRecord.v2'}
  })) test('invalid authenticated record '+name,()=>{
    const bad=pack({...fourth,...patch});
    assert.equal(classify(c,bad),'foreign_or_invalid'); assert.throws(()=>transition(c,bad));
  });
  test('first revision refuses non-null parent',()=>assert.equal(classify(a,pack({...r1,previousHash:x})),'foreign_or_invalid'));
  test('missing only after current authentication',()=>{
    assert.equal(classify(a,null),'missing'); assert.equal(classify(Buffer.alloc(0),null),'foreign_or_invalid');
  });
  test('wrong authentication tag',()=>{
    const bad=wire({schema,encrypted:{...encrypted,tag:'0'.repeat(32)}});
    assert.equal(classify(a,bad),'foreign_or_invalid');
  });
  test('outer schema, duplicate keys, UTF-8 and type checks',()=>{
    for (const bad of [wire({schema:'Phil.PQ18.SealedJournal.v2',encrypted}),
      Buffer.from('{"schema":"ignored",'+one.toString().slice(1)), Buffer.from([255]),one.toString(),Buffer.alloc(0)])
      assert.equal(classify(a,bad),'foreign_or_invalid');
  });
  test('escaped outer and duplicate inner names refuse',()=>{
    const escaped=Buffer.from(one.toString().replace('"schema"', '"sc\\u0068ema"'));
    const duplicate=Buffer.from(one.toString().replace('"encrypted":{','"encrypted":{"iv":"ignored",'));
    for(const bad of [escaped,duplicate]) assert.equal(classify(one,bad),'foreign_or_invalid');
  });
  test('shared exact record cap',()=>{
    const max=Buffer.alloc(B.MAX_BYTES,32); one.copy(max);
    assert.equal(classify(max,max),'current');
    assert.equal(classify(a,Buffer.concat([max,Buffer.from(' ')])),'foreign_or_invalid');
  });
  const result={passed:checks.length, checks, platform:process.platform, node:process.version,
    scope:'Isolated codec, synthetic provider and disposable encrypted fixtures. No storage integration or physical durability test.'};
  fs.writeFileSync(path.join(__dirname,'results/journal-v3-codec-tests.json'),JSON.stringify(result,null,2)+'\n');
}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'phil-codec-'));
run(root).finally(()=>fs.rmSync(root,{recursive:true,force:true})).catch(error=>{
  console.error(error.stack); process.exitCode=1;
});
