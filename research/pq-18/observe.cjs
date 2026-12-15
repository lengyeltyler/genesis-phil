'use strict';
const proved=new WeakMap();
// Read-only local research collector. No signer, workflow, storage writer or send API.
const assert = require('node:assert/strict');
const req = require('node:module').createRequire(require('node:path').join(__dirname,'../pq-01/package.json'));
const e = req('ethers');
const {accountProof,freeze,uint,word,address,quantity} = require('./proofs.cjs');
const METHODS = new Set(['eth_chainId','eth_getBlockByNumber','eth_getProof','eth_getTransactionReceipt','eth_getTransactionByHash']);
const SLOTS = ['key0','key1','key2','epoch','controlNonce','pendingId','pendingConfig','readyAt','entered','spendNonce'];
const hash = (types,values) => e.keccak256(e.AbiCoder.defaultAbiCoder().encode(types,values));
const checked = new WeakSet(),scopes=new WeakMap();
function fail(code) { const x=new Error(code); x.code=code; throw x; }
function header(b) {
  assert(b); const h={number:quantity(b.number).toString(),hash:word(b.hash),stateRoot:word(b.stateRoot),timestamp:quantity(b.timestamp).toString()};
  return h;
}
function enrollment(t) {
  assert.equal(t.chainId,'31337'); word(t.genesisHash); address(t.relay);
  const en=t.enrollment; for(const k of ['account','verifier','token'])address(en[k]);
  for(const k of ['accountCodehash','verifierCodehash','tokenCodehash','profile'])word(en[k]);
  assert.deepEqual(Object.keys(en.slots).sort(),[...SLOTS].sort());
  const ss=Object.values(en.slots).map(s=>uint(s).toString());assert.equal(new Set(ss).size,ss.length);
  assert.equal(new Set([en.account,en.verifier,en.token,t.relay].map(address)).size,4);
}
async function collect({rpc,trusted,signerCheckpoints,operation=null,previousInclusion=null,now,timeoutMs=5000}) {
  // Inputs are enrollment/journal/checkpoint data supplied by a future validated caller.
  // This API does not authenticate files or manufacture an action capability.
  let last='observation_unavailable';
  try {
    ({trusted,signerCheckpoints,operation,previousInclusion}=structuredClone({trusted,signerCheckpoints,operation,previousInclusion}));
    assert.equal(typeof rpc,'function');enrollment(trusted);uint(now,64);
    assert(Number.isSafeInteger(timeoutMs)&&timeoutMs>=1&&timeoutMs<=10000);
    assert(Array.isArray(signerCheckpoints)&&signerCheckpoints.length>=2&&signerCheckpoints.length<=3);
    assert.equal(new Set(signerCheckpoints.map(c=>c.slot)).size,signerCheckpoints.length);
    for(const c of signerCheckpoints){assert([0,1,2].includes(c.slot));uint(c.number);word(c.hash);}
    if(previousInclusion){assert(operation);uint(previousInclusion.number);word(previousInclusion.hash);}
    if(operation){word(operation.hash);word(operation.digest);address(operation.relay);assert.equal(address(operation.relay),address(trusted.relay));uint(operation.relayNonce);assert(['transfer','revokeSpend'].includes(operation.method));assert(operation.request);assert(typeof operation.data==='string'&&operation.data.length<=131072);}
  } catch {return freeze({schema:'Phil.PQ18.Observation.v1',status:'unavailable',reason:'invalid_input',attempts:0});}
  for(let attempt=1;attempt<=3;attempt++) {
    const seen=new Map();let H;
    async function read(method,params) {
      assert(METHODS.has(method));let timer;
      try {return await Promise.race([Promise.resolve().then(()=>rpc(method,params)),new Promise((_,reject)=>{timer=setTimeout(()=>{const x=new Error('rpc_timeout');x.code='rpc_timeout';reject(x);},timeoutMs);})]);}
      finally {clearTimeout(timer);}
    }
    async function at(n) {
      const b=header(await read('eth_getBlockByNumber',[e.toQuantity(BigInt(n)),false]));
      assert.equal(b.number,String(n));const old=seen.get(b.number);if(old&&JSON.stringify(old)!==JSON.stringify(b))fail('chain_changed');
      seen.set(b.number,b);return b;
    }
    try {
      assert.equal(quantity(await read('eth_chainId',[])).toString(),trusted.chainId);
      assert.equal((await at('0')).hash,trusted.genesisHash.toLowerCase());
      H=header(await read('eth_getBlockByNumber',['latest',false]));
      if(seen.has(H.number)&&JSON.stringify(seen.get(H.number))!==JSON.stringify(H))fail('chain_changed');
      seen.set(H.number,H);
      if(BigInt(H.timestamp)>BigInt(now)||BigInt(now)-BigInt(H.timestamp)>120n)fail('stale_or_future_head');
      const ancestry=[];
      for(const cp of signerCheckpoints){
        if(BigInt(cp.number)>BigInt(H.number))ancestry.push({slot:cp.slot,status:'regressed'});
        else ancestry.push({slot:cp.slot,status:(await at(cp.number)).hash===cp.hash.toLowerCase()?'compatible':'conflict'});
      }
      const en=trusted.enrollment,tag=e.toQuantity(BigInt(H.number));
      async function proof(a,slots){const p=await read('eth_getProof',[a,slots.map(s=>e.toBeHex(BigInt(s),32)),tag]);assert(Buffer.byteLength(JSON.stringify(p))<=2*1024*1024);return accountProof(H.stateRoot,a,p,slots);}
      const ap=await proof(en.account,Object.values(en.slots)),vp=await proof(en.verifier,[]),tp=await proof(en.token,[]),rp=await proof(trusted.relay,[]);
      assert.equal(ap.codehash,word(en.accountCodehash));assert.equal(vp.codehash,word(en.verifierCodehash));assert.equal(tp.codehash,word(en.tokenCodehash));
      const val=k=>ap.values[en.slots[k]],keys=[0,1,2].map(i=>e.toBeHex(val('key'+i),32));
      assert(keys.every(k=>k!==e.ZeroHash)&&new Set(keys).size===3);
      const profile=hash(['bytes32','bytes32','address','bytes32'],[e.id('Phil.PQ.VerifierProfile.v1'),e.id('FIPS205.SLH-DSA-SHA2-128s.pure'),en.verifier,en.verifierCodehash]);assert.equal(profile,word(en.profile));
      const state={epoch:val('epoch').toString(),nonce:val('spendNonce').toString(),configuration:hash(['bytes32','bytes32','bytes32[3]'],[e.id('Phil.PQ.Configuration.v1'),profile,keys]),keys,relayNonce:rp.nonce.toString(),pending:val('pendingId')!==0n||val('pendingConfig')!==0n||val('readyAt')!==0n,entered:val('entered')!==0n};
      let inclusion={status:'not_observed',receipt:null,previous:previousInclusion};
      if(operation) {
        const receipt=await read('eth_getTransactionReceipt',[operation.hash]);
        if(!receipt){
          if(previousInclusion) inclusion.status=BigInt(previousInclusion.number)>BigInt(H.number)||(await at(previousInclusion.number)).hash!==previousInclusion.hash.toLowerCase()?'orphaned_local':'missing_after_observation';
        } else {
          assert.equal(word(receipt.transactionHash),word(operation.hash));const n=quantity(receipt.blockNumber).toString();
          if(BigInt(n)>BigInt(H.number))fail('chain_changed');
          const b=await at(n);
          if(b.hash!==word(receipt.blockHash))fail('receipt_not_canonical');
          const tx=await read('eth_getTransactionByHash',[operation.hash]);assert(tx);
          assert.equal(word(tx.hash),word(operation.hash));assert.equal(address(tx.to),address(en.account));assert.equal(address(tx.from),address(trusted.relay));assert.equal(quantity(tx.nonce).toString(),operation.relayNonce);assert.equal(tx.input,operation.data);assert.equal(word(tx.blockHash),b.hash);
          const status=quantity(receipt.status);assert(status===0n||status===1n);
          let outcome='included_reverted_local';
          if(status===1n){
            assert(Array.isArray(receipt.logs)&&receipt.logs.length<=1024);const iface=new e.Interface(trusted.abi),name=operation.method==='transfer'?'TransferResult':'SpendRevoked';
            const events=receipt.logs.filter(x=>address(x.address)===address(en.account)).map(x=>{try{return iface.parseLog(x);}catch{return null;}}).filter(x=>x&&x.name===name&&x.args.digest===operation.digest);
            assert.equal(events.length,1);const event=events[0];assert.equal((operation.method==='transfer'?event.args.nonce:event.args.oldNonce).toString(),operation.request.nonce);
            if(operation.method==='revokeSpend')assert.equal(event.args.newNonce,BigInt(operation.request.nonce)+1n);
            outcome=operation.method==='transfer'&&!event.args.success?'included_asset_failed_local':'included_success_local';
          }
          inclusion={status:outcome,receipt:{number:n,hash:b.hash,transactionHash:operation.hash},previous:previousInclusion};
        }
      }
      // Bracket every historical number read as well as H. No mining or mutation.
      for(const [n,b] of [...seen])assert.deepEqual(await at(n),b);
      const result=freeze({schema:'Phil.PQ18.Observation.v1',status:'ok',attempts:attempt,head:H,state,ancestry,inclusion,pendingRelay:'unknown',trust:'Local RPC headers; MPT-verified state; provider-observed receipts; no consensus finality.'});
      proved.set(result,require('./relay-enrollment.cjs').enrollment(en,ap).digest);
      checked.add(result);scopes.set(result,{trusted,operation,previousInclusion});return result;
    } catch(err){last=['rpc_timeout','chain_changed','stale_or_future_head','receipt_not_canonical'].includes(err.code)?err.code:'evidence_invalid_or_unavailable';}
  }
  return freeze({schema:'Phil.PQ18.Observation.v1',status:'unavailable',reason:last,attempts:3});
}
module.exports={collect,provedEnrollment:x=>proved.get(x),isCollected:x=>checked.has(x),isCollectedFor:(x,scope)=>{try{assert.deepEqual(scopes.get(x),scope);return checked.has(x);}catch{return false;}}};
