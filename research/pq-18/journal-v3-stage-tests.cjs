'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto'), fs = require('node:fs');
const os = require('node:os'), path = require('node:path');
const B = require('./exact-bytes.cjs'), C = require('./journal-v3-codec.cjs');
const E = require('./journal-v3-envelope.cjs'), S = require('./journal-v3-stage.cjs');
const D = require('../pq-16/storage.cjs');
const {create} = require('./assembler-fixtures.cjs'), {collect} = require('./observe.cjs');
const checks = [];
function test(name, fn) { fn(); checks.push(name); console.log('PASS',name); }
const wire = x => Buffer.from(JSON.stringify(x));
function pad(bytes) {
  const out = Buffer.alloc(B.MAX_BYTES,32);
  bytes.copy(out);
  return out;
}

async function run(root) {
  const {journal,source,binding,password} = await create(root);
  const scope = {sourceSessionId:binding.sessionId,authorityStoreId:'a'.repeat(64),
    operationId:'1',binding:binding.trusted};
  const ctx = {password,scope,storeId:crypto.randomBytes(32).toString('hex')};
  const trusted = {...binding.trusted,enrollment:binding.enrollment};
  const operation = {hash:journal.hash,digest:journal.digest,relay:trusted.relay,relayNonce:'4',
    data:journal.data,method:'transfer',request:journal.request};
  Object.assign(source.operation,operation);
  const first = C.begin(ctx,journal).bytes;
  const before = pad(first);
  source.include(1);
  const observe = previousInclusion => collect({rpc:source.rpc,trusted,operation,
    signerCheckpoints:source.signerCheckpoints,previousInclusion,now:'1000'});
  const second = C.advance(before,ctx,{trusted,observation:await observe(null)}).bytes;
  const after = pad(second);
  const stage = S.build(before,after,ctx);
  const pair = {before:B.encode(before),after:B.encode(after)};
  const pack = fields => E.seal(E.STAGE,fields,ctx);
  const open = (bytes,parent=before) => S.decode(bytes,parent,ctx);
  const r1 = E.unseal(E.RECORD,before,ctx), r2 = E.unseal(E.RECORD,after,ctx);

  test('maximum pair at exact compact wire bound',()=>{
    assert.equal(E.RECORD_PLAIN,262035);
    assert.equal(E.STAGE_PLAIN,1398128);
    assert.equal(E.STAGE_BYTES,2796479);
    assert.equal(stage.length,E.STAGE_BYTES);
    assert.equal(wire(pair).length,E.STAGE_PLAIN);
    assert.deepEqual(E.unseal(E.STAGE,stage,ctx),pair);
    const restored = open(stage);
    assert.deepEqual(restored.before,before);
    assert.deepEqual(restored.after,after);
  });
  test('stage one byte over fails before parsing',()=>{
    assert.throws(()=>open(Buffer.concat([stage,Buffer.from(' ')])),/stage capacity/);
  });
  test('one byte over stage plaintext limit',()=>{
    assert.throws(()=>pack({...pair,after:pair.after+' '}),/plaintext capacity/);
  });
  test('exact record plaintext and one byte over using synthetic JSON strings',()=>{
    const text = 'a'.repeat(E.RECORD_PLAIN-2);
    assert.equal(E.seal(E.RECORD,text,ctx).length,B.MAX_BYTES);
    assert.throws(()=>E.seal(E.RECORD,text+'a',ctx),/plaintext capacity/);
  });
  test('oversized record refuses before build',()=>{
    assert.throws(()=>S.build(before,Buffer.concat([after,Buffer.alloc(1)]),ctx),/record capacity/);
  });
  test('input and getter mutations cannot change decoded images',()=>{
    const input=Buffer.from(stage), current=Buffer.from(before), result=open(input,current);
    input.fill(0); current.fill(0); result.before.fill(0); result.after.fill(0);
    assert.deepEqual(result.before,before); assert.deepEqual(result.after,after);
  });
  test('current must match staged parent byte for byte',()=>{
    assert.throws(()=>open(stage,first),/parent mismatch/);
    assert.throws(()=>open(stage,after),/parent mismatch/);
  });
  test('valid records with wrong parent digest fail build and decode',()=>{
    assert.throws(()=>S.build(first,after,ctx),/history/);
    assert.throws(()=>open(pack({...pair,before:B.encode(first)}),first),/history/);
  });
  test('reseal-only child refused on both paths',()=>{
    const reseal=E.seal(E.RECORD,{...r2,journal:r1.journal},ctx);
    assert.throws(()=>S.build(before,reseal,ctx),/reseal only/);
    assert.throws(()=>open(pack({...pair,after:B.encode(reseal)})),/reseal only/);
  });
  source.tx=null; source.receipt=null;
  const {number,hash}=r2.journal.lastInclusion;
  const third=C.advance(after,ctx,{trusted,observation:await observe({number,hash})}).bytes;
  test('endpoint consistency cannot authorize a skipped transition',()=>{
    assert.equal(C.classify(third,before,ctx),'export_pending');
    assert.throws(()=>open(pack({...pair,after:B.encode(third)})),/nonconsecutive/);
    assert.throws(()=>S.build(before,third,ctx),/nonconsecutive/);
  });
  test('second adjacent transition round trips with smaller child',()=>{
    const result=open(S.build(after,third,ctx),after);
    assert.deepEqual(result.before,after); assert.deepEqual(result.after,third);
  });
  for (const field of ['before','after']) {
    test(field+' noncanonical pad bits refused after authentication',()=>{
      const bad=pair[field].slice(0,-2)+'B=';
      assert.deepEqual(Buffer.from(bad,'base64'),field==='before'?before:after);
      assert.throws(()=>open(pack({...pair,[field]:bad})),/noncanonical/);
    });
    test(field+' missing padding, trailing newline and empty data refused',()=>{
      for (const bad of ['YQ','YQ==\n','']) assert.throws(()=>open(pack({...pair,[field]:bad})));
    });
  }
  test('authenticated unknown or reordered stage fields refused',()=>{
    assert.throws(()=>open(pack({after:pair.after,before:pair.before})),/stage framing/);
    assert.throws(()=>open(pack({before:'',after:'',extra:1})));
  });
  test('modified ciphertext fails authentication',()=>{
    const e=JSON.parse(stage);
    e.encrypted.ciphertext=(e.encrypted.ciphertext[0]==='0'?'1':'0')+e.encrypted.ciphertext.slice(1);
    assert.throws(()=>open(wire(e)),/authenticate/);
  });
  test('record and stage type relabeling fails authentication both ways',()=>{
    for(const [bytes,type] of [[first,E.STAGE],[pack({before:'',after:''}),E.RECORD]]) {
      const relabeled=wire({...JSON.parse(bytes),schema:type});
      assert.throws(()=>E.unseal(type,relabeled,ctx),/authenticate/);
    }
  });
  test('shared PQ-16 domain cannot substitute even after schema relabeling',()=>{
    const legacy=D.seal(r1,password), modern=JSON.parse(first).encrypted;
    const masquerade=wire({schema:E.RECORD,encrypted:{...legacy,schema:modern.schema}});
    assert.throws(()=>E.unseal(E.RECORD,masquerade,ctx),/authenticate/);
    assert.throws(()=>D.unseal({...modern,schema:legacy.schema},password),/authenticate/);
  });
  test('scope and store ID are cryptographically bound for both types',()=>{
    for (const change of [{storeId:'b'.repeat(64)},{scope:{...scope,operationId:'2'}}]) {
      for(const [type,bytes] of [[E.RECORD,first],[E.STAGE,stage]])
        assert.throws(()=>E.unseal(type,bytes,{...ctx,...change}),/authenticate/);
    }
  });
  test('equivalent scope key order preserves AAD',()=>{
    const reordered=Object.fromEntries(Object.entries(scope).reverse());
    assert.deepEqual(S.decode(stage,before,{...ctx,scope:reordered}).after,after);
  });
  const assess = (current, input=stage, context=ctx) => S.assessInstall(input,current,context);
  test('assessment recognizes exact parent without changing inputs',()=>{
    const saved=Buffer.from(stage), parent=Buffer.from(before);
    assert.equal(assess(parent,saved),'roll_forward_eligible');
    assert.deepEqual(saved,stage); assert.deepEqual(parent,before);
  });
  test('installed child is distinct from a decodable parent',()=>{
    assert.equal(assess(after),'already_installed_clear_stage');
    assert.throws(()=>open(stage,after),/parent mismatch/);
  });
  test('stale stage after another genuine advance is preserved',()=>{
    assert.equal(assess(third),'foreign_preserve');
    assert.equal(assess(third,S.build(after,third,ctx)),'already_installed_clear_stage');
  });
  test('equivalent JSON at either revision cannot match padded bytes',()=>{
    for (const image of [first,second]) assert.equal(assess(image),'foreign_preserve');
  });
  test('same-revision fork is preserved',()=>{
    const fork=E.seal(E.RECORD,r2,ctx);
    assert.equal(assess(fork),'foreign_preserve');
  });
  test('missing, malformed and oversized current evidence is preserved',()=>{
    for (const image of [null,Buffer.alloc(0),Buffer.from('broken'),Buffer.alloc(B.MAX_BYTES+1)])
      assert.equal(assess(image),'foreign_preserve');
  });
  test('invalid stage takes precedence over missing or matching current',()=>{
    const damaged=JSON.parse(stage);
    const e=damaged.encrypted;
    e.tag=(e.tag[0]==='0'?'1':'0')+e.tag.slice(1);
    for (const current of [null,before,after]) assert.equal(assess(current,wire(damaged)),'invalid_stage');
  });
  test('foreign authentication context invalidates stage',()=>{
    assert.equal(assess(after,stage,{...ctx,scope:{...scope,operationId:'2'}}),'invalid_stage');
    assert.equal(assess(before,stage,{...ctx,storeId:'c'.repeat(64)}),'invalid_stage');
  });
  test('unreadable or oversized stage never yields a positive label',()=>{
    for (const input of [null,Buffer.alloc(0),Buffer.from('{'),Buffer.alloc(E.STAGE_BYTES+1)])
      assert.equal(assess(after,input),'invalid_stage');
  });
  test('authenticated noncanonical base64 blocks installed label',()=>{
    const bad=pair.before.slice(0,-2)+'B=';
    assert.equal(assess(after,pack({...pair,before:bad})),'invalid_stage');
  });
  test('matching child cannot hide a wrong parent digest',()=>{
    assert.equal(assess(after,pack({...pair,before:B.encode(first)})),'invalid_stage');
  });
  test('authenticated skipped transition cannot match either endpoint',()=>{
    const skipped=pack({...pair,after:B.encode(third)});
    for (const current of [before,third]) assert.equal(assess(current,skipped),'invalid_stage');
  });
  test('identical or reversed images fail before comparing current',()=>{
    assert.equal(assess(before,pack({...pair,after:pair.before})),'invalid_stage');
    assert.equal(assess(before,pack({before:pair.after,after:pair.before})),'invalid_stage');
  });
  test('reseal-only child cannot be treated as installed',()=>{
    const reseal=E.seal(E.RECORD,{...r2,journal:r1.journal},ctx);
    assert.equal(assess(reseal,pack({...pair,after:B.encode(reseal)})),'invalid_stage');
  });
  const inspect = (current,temp,input=stage) => S.assessWithTemp(input,current,temp,ctx);
  const preserve = 'foreign_preserve';
  const forward = 'roll_forward_eligible', installed = 'already_installed_clear_stage';
  const torn = after.subarray(0,Math.floor(second.length/2));
  const temps = [
    ['absent',null,'absent'], ['exact child',after,'after'],
    ['torn',torn,'inconsistent'], ['other record',before,'inconsistent']
  ];
  const rows = [
    ['parent',before,'before',[forward,forward,preserve,preserve]],
    ['child',after,'after',[installed,installed,preserve,preserve]],
    ['advanced',third,'adjacent_descendant_of_after',Array(4).fill(preserve)],
    ['missing',null,'missing',Array(4).fill(preserve)]
  ];
  for (const [name,current,currentRelation,labels] of rows) {
    for (const [i,[kind,temp,tempRelation]] of temps.entries()) {
      test('temporary image: '+name+' with '+kind,()=>{
        const result=inspect(current,temp);
        assert.deepEqual(result,{label:labels[i],currentRelation,tempRelation});
        assert(Object.isFrozen(result));
      });
    }
  }
  test('only explicit null means confirmed temporary absence',()=>{
    for (const temp of [undefined,'',Buffer.alloc(0),Buffer.alloc(B.MAX_BYTES+1),
      new Uint8Array(after),second,third]) {
      assert.deepEqual(inspect(after,temp),{label:preserve,currentRelation:'after',tempRelation:'inconsistent'});
    }
  });
  test('non-Buffer current cannot act as exact parent',()=>{
    for (const value of [undefined,new Uint8Array(before),before.toString(),Buffer.alloc(B.MAX_BYTES+1)]) {
      assert.equal(assess(value),preserve);
      assert.deepEqual(inspect(value,null),{label:preserve,currentRelation:'unreadable',tempRelation:'absent'});
    }
  });
  test('unrelated and unreadable current evidence remains diagnostic',()=>{
    for (const [bytes,relation] of [[second,'diverged'],[first,'diverged'],
      [E.seal(E.RECORD,r2,ctx),'diverged'],[Buffer.from('bad'),'unauthenticated']]) {
      assert.deepEqual(inspect(bytes,after),{label:preserve,currentRelation:relation,tempRelation:'after'});
    }
  });
  source.include(1);
  const fourth=C.advance(third,ctx,{trusted,observation:await observe({number,hash})}).bytes;
  test('genuine longer gap shows only endpoint consistency',()=>{
    assert(C.checkTransition(third,fourth,ctx));
    assert.deepEqual(inspect(fourth,null),{label:preserve,
      currentRelation:'endpoint_consistent_descendant',tempRelation:'absent'});
    assert.deepEqual(inspect(before,null,S.build(third,fourth,ctx)),{label:preserve,
      currentRelation:'endpoint_consistent_older',tempRelation:'absent'});
  });
  test('adjacent reseal cannot fall back to endpoint consistency',()=>{
    const r3=E.unseal(E.RECORD,third,ctx);
    const reseal=E.seal(E.RECORD,{...r3,journal:r2.journal},ctx);
    assert.deepEqual(inspect(reseal,null),{label:preserve,currentRelation:'diverged',tempRelation:'absent'});
  });
  test('stage validation takes precedence across all temp states',()=>{
    const reversed=pack({before:pair.after,after:pair.before});
    for(const [,temp] of temps) {
      for(const input of [null,reversed]) {
        assert.deepEqual(inspect(after,temp,input),{label:'invalid_stage',
          currentRelation:'unchecked',tempRelation:'unchecked'});
      }
    }
  });
  test('assessment preserves all three inputs and exposes strings only',()=>{
    const inputs=[stage,after,after].map(x=>Buffer.from(x));
    const result=S.assessWithTemp(...inputs,ctx);
    assert.deepEqual(inputs,[stage,after,after]);
    assert(Object.values(result).every(x=>typeof x==='string'));
    assert.equal(assess(after),installed);
    assert.throws(()=>open(stage,after),/parent mismatch/);
  });
  const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
  const review = S.snapshotEvidence(stage,before,after,ctx);
  const unchanged = {status:'unchanged',changed:[]};
  const stale = (...changed) => ({status:'stale',changed});
  test('maximum-size snapshot binds all five exact byte images',()=>{
    assert.deepEqual(review,{contextDigest:review.contextDigest,label:forward,currentRelation:'before',tempRelation:'after',
      digests:{stage:sha(stage),current:sha(before),temp:sha(after),before:sha(before),after:sha(after)}});
    assert(Object.isFrozen(review) && Object.isFrozen(review.digests));
  });
  test('new copies of identical inputs reproduce immutable review',()=>{
    const result=S.recheck(review,Buffer.from(stage),Buffer.from(before),Buffer.from(after),ctx);
    assert.deepEqual(result,unchanged);
    assert(Object.isFrozen(result) && Object.isFrozen(result.changed));
  });
  test('one-byte stage damage invalidates both authenticated images',()=>{
    const changed=Buffer.from(stage);
    changed[0]^=1;
    assert.deepEqual(S.recheck(review,changed,before,after,ctx),
      stale('stage','before','after','label','currentRelation','tempRelation'));
  });
  test('one changed current whitespace byte invalidates exact match',()=>{
    const changed=Buffer.from(before);
    changed[changed.length-1]=10;
    assert.deepEqual(S.recheck(review,stage,changed,after,ctx),stale('current','label','currentRelation'));
  });
  test('one changed temp whitespace byte invalidates exact match',()=>{
    const changed=Buffer.from(after);
    changed[changed.length-1]=10;
    assert.deepEqual(S.recheck(review,stage,before,changed,ctx),stale('temp','label','tempRelation'));
  });
  test('valid temp exchanged for torn temp',()=>{
    assert.deepEqual(S.recheck(review,stage,before,torn,ctx),stale('temp','label','tempRelation'));
  });
  test('two torn temps differ even with identical preserve diagnostics',()=>{
    const original=S.snapshotEvidence(stage,before,torn,ctx);
    const other=Buffer.from(torn);
    other[0]^=1;
    assert.deepEqual(S.recheck(original,stage,before,other,ctx),stale('temp'));
  });
  test('explicit absence and empty file differ in both directions',()=>{
    const empty=Buffer.alloc(0);
    const absent=S.snapshotEvidence(stage,null,null,ctx);
    const present=S.snapshotEvidence(stage,null,empty,ctx);
    assert.equal(absent.digests.current,null); assert.equal(absent.digests.temp,null);
    assert.equal(present.digests.temp,sha(empty));
    assert.deepEqual(S.recheck(absent,stage,null,null,ctx),unchanged);
    assert.deepEqual(S.recheck(absent,stage,null,empty,ctx),stale('temp','tempRelation'));
    assert.deepEqual(S.recheck(present,stage,null,null,ctx),stale('temp','tempRelation'));
  });
  test('distinct sealing of the same stage changes only the stage digest',()=>{
    const replacement=pack(pair);
    assert.deepEqual(S.recheck(review,replacement,before,after,ctx),stale('stage'));
  });
  test('resealed child in a new valid stage changes both stage and child identity',()=>{
    // Test fixture only. Ordinary advance never reseals an existing revision.
    const other=E.seal(E.RECORD,r2,ctx);
    const absent=S.snapshotEvidence(stage,before,null,ctx);
    assert.deepEqual(S.recheck(absent,S.build(before,other,ctx),before,null,ctx),stale('stage','after'));
  });
  test('two distinct adjacent descendants cannot share a review',()=>{
    const later=S.snapshotEvidence(stage,third,null,ctx);
    const other=E.seal(E.RECORD,E.unseal(E.RECORD,third,ctx),ctx);
    assert.equal(later.currentRelation,'adjacent_descendant_of_after');
    assert.deepEqual(S.recheck(later,stage,other,null,ctx),stale('current'));
  });
  test('advancing both stage images with identical preserve diagnostics',()=>{
    const missing=S.snapshotEvidence(stage,null,null,ctx);
    assert.deepEqual(S.recheck(missing,S.build(after,third,ctx),null,null,ctx),
      stale('stage','before','after'));
  });
  test('review retains no caller-owned input references',()=>{
    const inputs=[stage,before,after].map(x=>Buffer.from(x));
    const snapshot=S.snapshotEvidence(...inputs,ctx);
    assert.deepEqual(inputs,[stage,before,after]);
    inputs.forEach(bytes=>bytes.fill(0));
    assert.deepEqual(snapshot,review);
  });
  test('failure to reauthenticate cannot reproduce a valid review',()=>{
    assert.deepEqual(S.recheck(review,stage,before,after,{...ctx,storeId:'f'.repeat(64)}),
      stale('contextDigest','before','after','label','currentRelation','tempRelation'));
  });
  test('repeated invalid stage or absence cannot be unchanged',()=>{
    for(const bad of [null,Buffer.from('broken')]) {
      const invalid=S.snapshotEvidence(bad,null,null,ctx);
      assert.equal(invalid.label,'invalid_stage');
      assert.equal(invalid.digests.before,null); assert.equal(invalid.digests.after,null);
      assert.deepEqual(S.recheck(invalid,bad,null,null,ctx),stale('invalid_stage'));
    }
  });
  test('unreadable inputs cannot collapse into confirmed absence',()=>{
    const absent=S.snapshotEvidence(stage,null,null,ctx);
    for(const bad of [undefined,new Uint8Array(after),Buffer.alloc(B.MAX_BYTES+1)]) {
      assert.throws(()=>S.snapshotEvidence(stage,null,bad,ctx),/bounded Buffers/);
      assert.deepEqual(S.recheck(absent,stage,null,bad,ctx),stale('temp'));
    }
    assert.deepEqual(S.recheck(review,Buffer.alloc(E.STAGE_BYTES+1),undefined,undefined,ctx),
      stale('stage','current','temp'));
  });
  test('digests alone cannot bypass inconsistent recorded diagnostics',()=>{
    const altered={...review,label:installed,currentRelation:'after',tempRelation:'absent'};
    assert.deepEqual(S.recheck(altered,stage,before,after,ctx),stale('label','currentRelation','tempRelation'));
  });
  const raw = () => ({stage,current:before,temp:after,context:ctx});
  test('context fingerprint uses canonical public scope and all schema identifiers',()=>{
    // Independent key ordering via JSON replacer, with explicit schema literals.
    const sorted = (key,x) => x && typeof x==='object' && !Array.isArray(x)
      ? Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])) : x;
    const scopeHash=sha(Buffer.from(JSON.stringify(scope,sorted)));
    const expected=sha(wire({domain:'Phil.PQ18.Encrypted.v3',envelope:'Phil.PQ18.SealedJournal.v3',
      record:'Phil.PQ18.SealedJournalRecord.v3',scopeHash,stage:'Phil.PQ18.SealedJournalStage.v3',storeId:ctx.storeId}));
    assert.equal(review.contextDigest,expected);
    const reordered=Object.fromEntries(Object.entries(scope).reverse());
    assert.deepEqual(S.recheck(review,stage,before,after,{...ctx,scope:reordered}),unchanged);
  });
  test('password change fails authentication without changing the public context digest',()=>{
    const wrong={...ctx,password:crypto.randomBytes(32).toString('hex')};
    assert.equal(S.snapshotEvidence(stage,before,after,wrong).contextDigest,review.contextDigest);
    assert.deepEqual(S.recheck(review,stage,before,after,wrong),
      stale('before','after','label','currentRelation','tempRelation'));
  });
  test('scope change is named even when another observation is unavailable',()=>{
    const other={...ctx,scope:{...scope,operationId:'2'}};
    assert.deepEqual(S.recheck(review,stage,before,after,other),
      stale('contextDigest','before','after','label','currentRelation','tempRelation'));
    assert.deepEqual(S.recheck(review,stage,before,undefined,other),stale('contextDigest','temp'));
    assert.deepEqual(S.recheck(review,stage,before,after,null),stale('contextDigest'));
  });
  test('identical evidence with a missing or altered context digest is stale',()=>{
    const {contextDigest,...old}=review;
    assert.deepEqual(S.recheck(old,stage,before,after,ctx),stale('contextDigest'));
    assert.deepEqual(S.recheck({...old,contextDigest:'wrong'},stage,before,after,ctx),stale('contextDigest'));
  });
  test('session privately captures once and decides once from a second observation',()=>{
    let calls=0;
    const session=S.openReviewSession(()=>{ calls++; return raw(); });
    assert.equal(calls,1); assert(Object.isFrozen(session));
    assert.deepEqual(Reflect.ownKeys(session),['decide']);
    assert.equal(session.decide(),forward);
    assert.equal(session.decide(),'stale');
    assert.equal(calls,2);
  });
  test('unchanged child and preserve outcomes remain diagnostic only',()=>{
    assert.equal(S.openReviewSession(()=>({...raw(),current:after})).decide(),installed);
    assert.equal(S.openReviewSession(()=>({...raw(),temp:torn})).decide(),preserve);
  });
  test('session refuses a copied review at capture and decision',()=>{
    const forged=structuredClone(review);
    assert.throws(()=>S.openReviewSession(forged));
    assert.throws(()=>S.openReviewSession(raw,forged));
    assert.throws(()=>S.openReviewSession(()=>forged));
    assert.throws(()=>S.openReviewSession(()=>({...raw(),review:forged})));
    const session=S.openReviewSession(raw);
    assert.equal(session.decide(forged),'stale');
    assert.equal(session.decide(),'stale');
  });
  test('review substitution on second observation cannot replace private evidence',()=>{
    let data=raw();
    const session=S.openReviewSession(()=>data);
    data=structuredClone(review);
    assert.equal(session.decide(),'stale');
  });
  test('direct mutation between capture and decision consumes the attempt',()=>{
    const data={...raw(),current:Buffer.from(before)};
    const session=S.openReviewSession(()=>data);
    data.current[0]^=1;
    assert.equal(session.decide(),'stale');
    data.current[0]^=1;
    assert.equal(session.decide(),'stale');
  });
  test('a different stage with identical diagnostics cannot decide',()=>{
    const data=raw();
    const session=S.openReviewSession(()=>data);
    data.stage=pack(pair);
    assert.equal(session.decide(),'stale');
  });
  test('session observes context mutation in place',()=>{
    const data={...raw(),context:structuredClone(ctx)};
    const session=S.openReviewSession(()=>data);
    data.context.scope.operationId='2';
    assert.equal(session.decide(),'stale');
  });
  test('repeated invalid stage never produces a decision label',()=>{
    const broken={...raw(),stage:Buffer.from('broken')};
    const session=S.openReviewSession(()=>broken);
    assert.equal(session.decide(),'stale'); assert.equal(session.decide(),'stale');
  });
  test('failed observation and unavailable evidence consume session',()=>{
    for (const fail of [()=>{throw Error('unavailable');},()=>({...raw(),temp:undefined})]) {
      let read=raw;
      const session=S.openReviewSession(()=>read());
      read=fail;
      assert.equal(session.decide(),'stale');
      read=raw;
      assert.equal(session.decide(),'stale');
    }
  });
  test('nested decision cannot reuse the session',()=>{
    let session, nested;
    session=S.openReviewSession(()=>{
      if (session) nested=session.decide();
      return raw();
    });
    assert.equal(session.decide(),forward);
    assert.equal(nested,'stale');
  });
  test('known limitation: restoration before second observation is invisible',()=>{
    const data={...raw(),temp:Buffer.from(after)};
    const session=S.openReviewSession(()=>data);
    data.temp[0]^=1; data.temp[0]^=1;
    assert.equal(session.decide(),forward);
  });
  const result={passed:checks.length,checks,platform:process.platform,node:process.version,
    scope:'Disposable synthetic provider and encrypted fixtures. In-memory stage, evidence and one-shot review session diagnostics. No filesystem lock.'};
  fs.writeFileSync(path.join(__dirname,'results/journal-v3-stage-tests.json'),JSON.stringify(result,null,2)+'\n');
}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'phil-stage-'));
run(root).finally(()=>fs.rmSync(root,{recursive:true,force:true})).catch(error=>{
  console.error(error.stack); process.exitCode=1;
});
