'use strict';
// Fixed three-slot laboratory diagnostic. Never feeds prepare or consume.
const assert=require('node:assert/strict');
const {isCollectedFor}=require('./observe.cjs');
const {freeze,word,address}=require('./proofs.cjs');
const methods=new Set(['eth_chainId','eth_getBlockByNumber','eth_getTransactionCount','eth_pendingTransactions']);
function count(x) {
  assert(typeof x==='string' && /^0x(?:0|[1-9a-f][0-9a-f]{0,15})$/i.test(x));
  return BigInt(x);
}
async function inspectPending(rpc,observation,scope,expected) {
  const blocked=(rows,extra={})=>freeze({pendingRelay:'unknown',executable:false,rows,...extra});
  const slots=[0,1,2];
  async function read(method,params) {
    assert(methods.has(method));
    let timer;
    try {
      return await Promise.race([Promise.resolve().then(()=>rpc(method,params)),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),2000);})]);
    } finally { clearTimeout(timer); }
  }
  try {
    assert.equal(observation.status,'ok');
    scope=structuredClone(scope);
    assert(isCollectedFor(observation,scope));
    const who=address(scope.trusted.relay),head=observation.head;
    assert(Array.isArray(expected) && expected.length===3);
    const reference=expected.map(word);
    assert(new Set(reference).size===3);
    assert.equal(count(await read('eth_chainId',[])),31337n);
    const genesis=await read('eth_getBlockByNumber',['0x0',false]);
    assert.equal(word(genesis.hash),word(scope.trusted.genesisHash));
    async function sample() {
      const b=await read('eth_getBlockByNumber',['latest',false]);
      assert.equal(word(b.hash),head.hash);
      assert.equal(count(b.number).toString(),head.number);
      const at=async tag=>count(await read('eth_getTransactionCount',[who,tag]));
      const mined=await at(b.number);
      assert.equal(String(mined),observation.state.relayNonce);
      assert.equal(await at('latest'),mined);
      const pending=await at('pending');
      assert(pending>=mined);
      const pool=await read('eth_pendingTransactions',[]);
      assert(Array.isArray(pool) && pool.length<=256);
      const hashes=slots.map(()=>[]),seen=new Set();
      for(const tx of pool) {
        if(address(tx.from)!==who) continue;
        const n=count(tx.nonce);
        assert(tx.blockNumber===null && n>=mined);
        const hash=word(tx.hash);
        assert(!seen.has(hash));
        seen.add(hash);
        if(n<=2n) hashes[Number(n)].push(hash);
      }
      return {mined,pending,hashes};
    }
    const a=await sample(), b=await sample();
    const end=await read('eth_getBlockByNumber',['latest',false]);
    assert.equal(word(end.hash),head.hash);
    assert.equal(count(end.number).toString(),head.number);
    const rows=slots.map(nonce=>{
      const x=a.hashes[nonce],y=b.hashes[nonce];
      let reason;
      if(x.length>1||y.length>1) reason='ambiguous_candidates';
      else if(x.length && y.length && x[0]!==y[0]) reason='competing_views';
      else if(x.length!==y.length || a.pending!==b.pending) reason='pool_changed';
      else if(BigInt(nonce)<b.mined) reason='nonce_consumed';
      else if(!y.length) reason=BigInt(nonce)<b.pending?'count_without_entry':'missing_local';
      else reason=y[0]===reference[nonce]?'occupied_local':'different_candidate';
      return {nonce,reason,action:'blocked'};
    });
    return blocked(rows,{head:head.hash,mined:String(b.mined),pending:[String(a.pending),String(b.pending)]});
  } catch {
    return blocked(slots.map(nonce=>({nonce,reason:'pool_evidence_unavailable',action:'blocked'})));
  }
}
module.exports={inspectPending};
