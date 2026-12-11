'use strict';
const path=require('node:path'),assert=require('node:assert/strict');
const L=require('../pq-17/lock.cjs'),F=require('./evidence-files.cjs'),{unseal}=require('./signer-codec.cjs');
const {uint,word,freeze}=require('./proofs.cjs');
function validateQuery(q){
  assert(q&&[0,1,2].includes(q.slot));uint(q.epoch);uint(q.nonce);word(q.publicKey);assert(q.enrollment&&typeof q.password==='string'&&q.password.length>=16&&q.password.length<=1024);
  F.privatePath(path.dirname(q.paths.state),true);F.privatePath(path.dirname(q.paths.witness),true);
  F.privatePath(q.paths.state);F.privatePath(q.paths.witness);assert.notEqual(path.resolve(q.paths.state),path.resolve(q.paths.witness));
}
function readLocked(q){
  const bytes=F.read(q.paths.state,2*1024*1024),wb=F.read(q.paths.witness,2*1024*1024),w=JSON.parse(wb);let s;
  try{
    assert.equal(w.schema,'Phil.PQ16.Witness.v1');assert.equal(w.ciphertextHash,F.sha(bytes));
    s=unseal(bytes,q.password);assert.equal(s.schema,'Phil.PQ16.LabState.v1');assert(/^[0-9a-f]{32}$/.test(s.id));assert(Number.isSafeInteger(s.revision)&&s.revision>=0);
    assert.equal(w.id,s.id);assert.equal(w.revision,s.revision);assert.equal(s.publicKey,q.publicKey);assert.deepEqual(s.enrollment,q.enrollment);
    uint(s.floor.epoch);uint(s.floor.nonce);assert(s.anchor&&s.anchor.schema==='Phil.PQ07.TrustedLabAnchor.v1');assert.deepEqual(s.anchor.enrollment,q.enrollment);
    const cp=s.anchor.checkpoint;assert.equal(cp.chainId,'31337');uint(cp.blockNumber);uint(cp.timestamp,64);word(cp.blockHash);word(cp.stateRoot);
    assert(s.intents&&typeof s.intents==='object'&&!Array.isArray(s.intents));assert(Object.keys(s.intents).length<=10000);
    for(const [key,v]of Object.entries(s.intents)){
      const m=/^(transfer|revoke):(0|[1-9][0-9]*):(0|[1-9][0-9]*)$/.exec(key);assert(m);uint(m[2]);uint(m[3]);assert(v&&typeof v==='object');word(v.digest);
      assert(BigInt(m[2])>BigInt(s.floor.epoch)||(m[2]===s.floor.epoch&&BigInt(m[3])>=BigInt(s.floor.nonce)),'intent below floor');
      if(v.response){assert.equal(v.response.digest,v.digest);assert.equal(v.response.publicKey,q.publicKey);assert.equal(v.response.slot,q.slot);}
    }
    const suffix=q.epoch+':'+q.nonce,transfer=s.intents['transfer:'+suffix],revoke=s.intents['revoke:'+suffix];
    const below=BigInt(q.epoch)<BigInt(s.floor.epoch)||(q.epoch===s.floor.epoch&&BigInt(q.nonce)<BigInt(s.floor.nonce));
    return freeze({schema:'Phil.PQ18.SignerIntent.v1',epoch:q.epoch,nonce:q.nonce,slot:q.slot,revision:String(s.revision),floor:{...s.floor},available:true,retained:!below,coverage:below?'pruned':'retained_or_never_used',transferDigest:transfer?.digest||null,revocation:!!revoke,checkpoint:{slot:q.slot,number:cp.blockNumber,hash:cp.blockHash},stateFingerprint:F.sha(bytes),witnessFingerprint:F.sha(wb)});
  }finally{if(s)s.secretKey=null;bytes.fill(0);wb.fill(0);}
}
// Multi-query callback runs with every signer lock held, in sorted path order.
// Only lock artifacts are written; no signer/witness/checkpoint files are changed.
async function withSignerQueries(queries,fn){
  queries=structuredClone(queries);
  assert(Array.isArray(queries)&&queries.length>=1&&queries.length<=3);queries.forEach(validateQuery);
  assert.equal(new Set(queries.map(q=>path.resolve(q.paths.state))).size,queries.length);assert.equal(new Set(queries.map(q=>q.slot)).size,queries.length);
  const held=[];try{
    for(const q of [...queries].sort((a,b)=>path.resolve(a.paths.state).localeCompare(path.resolve(b.paths.state))))held.push(L.acquire(q.paths.state+'.lock','read-only-intent-query'));
    const answers=queries.map(readLocked);const result=await fn(answers);
    for(let i=0;i<queries.length;i++){assert.equal(F.sha(F.read(queries[i].paths.state,2*1024*1024)),answers[i].stateFingerprint);assert.equal(F.sha(F.read(queries[i].paths.witness,2*1024*1024)),answers[i].witnessFingerprint);}
    return result;
  }finally{let error;for(const h of held.reverse()){try{L.release(h);}catch(e){error=e;}}if(error)throw error;}
}
const querySigner=q=>withSignerQueries([q],answers=>answers[0]);
module.exports={querySigner,withSignerQueries};
