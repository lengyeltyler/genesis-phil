'use strict';
// Disposable, diagnostic only. No file mutation, signing or sending.
const assert=require('node:assert/strict');
const e=require('../pq-01/node_modules/ethers');
const {freeze,word,address}=require('./proofs.cjs');
const {anchorFor,isReader}=require('./relay-ledger.cjs');
const {header,body,accountAt}=require('./relay-roots.cjs');
const proofs=new WeakMap();
function verifiedReceipt(review,reader) {
  const proof=proofs.get(review);
  assert(proof && proof.reader===reader && reader().tip===proof.tip);
  proofs.delete(review);
  return proof.event;
}
const methods=new Set(['eth_getProof','eth_chainId','eth_getBlockByNumber','eth_pendingTransactions','eth_getTransactionReceipt']);
const q=n=>e.toQuantity(n);
function number(x) {
  assert(typeof x==='string' && /^0x(0|[1-9a-f][0-9a-f]{0,15})$/.test(x));
  const value=Number(BigInt(x));
  assert(Number.isSafeInteger(value));
  return value;
}
function matches(tx,a,anchor) {
  // Ledger snapshot re-decodes every raw attempt, including the signature.
  // Also compare the actual fields in the provider response.
  const signed=e.Transaction.from(a.raw);
  assert.equal(word(tx.hash),a.hash);
  assert.equal(address(tx.from),anchor.relay);
  assert.equal(address(tx.to),anchor.account);
  assert.equal(number(tx.nonce),signed.nonce);
  assert(number(tx.type)===2 && number(tx.chainId)===31337 && number(tx.value)===0);
  assert(tx.input===signed.data && BigInt(tx.gas)===signed.gasLimit);
  assert(BigInt(tx.maxFeePerGas)===signed.maxFeePerGas && BigInt(tx.maxPriorityFeePerGas)===signed.maxPriorityFeePerGas);
  assert.deepEqual(tx.accessList,[]);
  assert(BigInt(tx.r)===BigInt(signed.signature.r) && BigInt(tx.s)===BigInt(signed.signature.s));
  assert.equal(number(tx.v),signed.signature.yParity);
}
async function reconcile({rpc,snapshot,observation,scope,target,budgetMs=5000,callMs=1500}) {
  const deadline=performance.now()+budgetMs;
  const stop=reason=>{throw Object.assign(Error(reason),{reason});};
  function checkTime(){if(performance.now()>=deadline) stop('overall_timeout');}
  const result=(reason,rows=[])=>freeze({reason,rows,relayCoverageUnavailable:rows.length===0,lowerRelayUnresolved:rows.length===0 || rows.some(r=>r.nonce<target),action:'blocked',pendingRelay:'unknown',executable:false});
  async function read(method,...params) {
    assert(methods.has(method));
    checkTime();
    const remaining=deadline-performance.now(), controller=new AbortController();
    let timer;
    try {
      const data=await Promise.race([
        Promise.resolve().then(()=>rpc(method,params,controller.signal)),
        new Promise((_,reject)=>{timer=setTimeout(()=>{
          const reason=remaining<=callMs?'overall_timeout':'call_timeout';
          reject(Object.assign(Error(reason),{reason}));
          controller.abort();
        },Math.min(remaining,callMs));})
      ]);
      checkTime();
      return data;
    } finally { clearTimeout(timer); }
  }
  try {
    assert([budgetMs,callMs].every(x=>Number.isSafeInteger(x)&&x>0&&x<=10000));
    assert(isReader(snapshot));
    const current=anchorFor(observation,scope),ledger=snapshot(),a=ledger.anchor;
    for(const key of ['chain','genesis','account','relay']) assert.equal(a[key],current[key]);
    if(ledger.events.at(-1)?.kind==='reservation') return result('signature_incomplete');
    const m=Number(current.floor),floor=Number(a.floor),height=Number(current.height),start=Number(a.height);
    if(![target,m,floor,height,start].every(Number.isSafeInteger) || m<floor || height<start ||
        target<m || target-floor>=32 || height-start>32) return result('window_unavailable');
    assert.equal(number(await read('eth_chainId')),31337);
    const block=(tag,full=false)=>read('eth_getBlockByNumber',tag,full);
    assert.equal(word((await block('0x0')).hash),a.genesis);
    const verifyHead=async()=>{
      const h=await block('latest');
      if(word(h.hash)!==current.block || number(h.number)!==height) stop('head_changed');
    };
    await verifyHead();
    const base=await block(q(start));
    if(word(base.hash)!==a.block || number(base.number)!==start) return result('anchor_conflict');
    header(base);
    assert.equal(base.stateRoot,a.root);
    let endRoot=base.stateRoot,receiptEvent;
    const en=scope.trusted.enrollment;
    const baseline=await accountAt(base,en,read);
    assert.equal(baseline.digest,a.enrollment);
    if(height===start)assert.equal(current.enrollment,a.enrollment);
    const drift=p=>p.state.controlNonce!=='0' || p.state.spendNonce!=='0';
    if(drift(baseline)) return result('account_start_unknown');
    // Check the named head first. EDR debug writes can invalidate old proofs.
    if(height!==start) {
      const end=await block(q(height));
      header(end);
      assert(end.hash===current.block && end.stateRoot===current.root && number(end.number)===height);
      const last=await accountAt(end,en,read);
      assert.equal(last.digest,current.enrollment);
      if(drift(last)) return result('account_nonce_changed');
      if(last.digest!==baseline.digest) return result('enrollment_changed');
    }
    const known=new Map(ledger.attempts.map(x=>[x.hash,x]));
    const mined=new Map(), canonical=new Map([[start,a.block]]);
    let foreign=false;
    for(let i=start+1;i<=height;i++) {
      const b=await block(q(i),true);
      assert(number(b.number)===i && word(b.parentHash)===canonical.get(i-1));
      canonical.set(i,word(b.hash));
      assert(Array.isArray(b.transactions) && b.transactions.length<=256);
      const receipts=await body(b,read);
      endRoot=b.stateRoot;
      if(i<height) {
        const history=await accountAt(b,en,read);
        if(drift(history)) return result('account_nonce_changed');
        if(history.digest!==baseline.digest) return result('enrollment_changed');
      }
      for(const tx of b.transactions) {
        if(address(tx.from)!==a.relay) {
          assert(!known.has(word(tx.hash)));
          continue;
        }
        const n=number(tx.nonce),hash=word(tx.hash),attempt=known.get(hash);
        assert(n===floor+mined.size && number(tx.blockNumber)===i && word(tx.blockHash)===b.hash);
        if(!attempt) foreign=true;
        else {
          matches(tx,attempt,a);
          const r=receipts.get(hash);
          assert(word(r.transactionHash)===hash && number(r.blockNumber)===i && word(r.blockHash)===b.hash);
          assert([0,1].includes(number(r.status)));
          const seen=observation.inclusion.receipt;
          if(seen?.transactionHash===hash && seen.hash===b.hash && seen.number===String(i))
            receiptEvent={kind:'receipt',hash,height:String(i),block:b.hash,status:String(number(r.status))};
          for(const old of ledger.events.filter(x=>x.kind==='receipt' && x.hash===hash && x.block===b.hash))
            assert(old.height===String(i) && old.status===String(number(r.status)));
        }
        mined.set(n,hash);
      }
    }
    assert(canonical.get(height)===current.block && endRoot===current.root);
    if(mined.size!==m-floor) return result('consumption_unverified');
    async function pool() {
      const txs=await read('eth_pendingTransactions');
      assert(Array.isArray(txs) && txs.length<=256);
      const slots=new Map();
      for(const tx of txs) {
        if(address(tx.from)!==a.relay) {
          assert(!known.has(word(tx.hash)));
          continue;
        }
        const n=number(tx.nonce),hash=word(tx.hash),attempt=known.get(hash);
        assert(tx.blockNumber===null && n>=m);
        if(slots.has(n)) stop('competing_candidates');
        if(attempt) matches(tx,attempt,a);
        slots.set(n,hash);
      }
      return slots;
    }
    const first=await pool(),second=await pool();
    await verifyHead();
    if(!require('node:util').isDeepStrictEqual(first,second)) return result('pool_changed');
    if(snapshot().tip!==ledger.tip) return result('ledger_changed');
    checkTime();
    const rows=[];
    const receipts=ledger.events.filter(x=>x.kind==='receipt');
    for(let n=m;n<=target;n++) {
      const attempts=ledger.attempts.filter(x=>x.nonce===String(n));
      const hash=first.get(n);
      let reason;
      if(hash && !known.has(hash)) reason='foreign_candidate';
      else if(!attempts.length) reason=n<target?'predecessor_unknown':'target_unrecorded';
      else if(receipts.some(r=>attempts.some(x=>x.hash===r.hash))) reason='orphaned_pending';
      else if(!hash) reason='outcome_unknown';
      else if(hash!==attempts.at(-1).hash) reason='superseded_candidate';
      else reason='local_pending';
      rows.push({nonce:n,reason});
    }
    const has=reason=>rows.some(x=>x.reason===reason);
    const account=foreign?'foreign_consumption':
      [...first.values()].some(hash=>!known.has(hash))?'foreign_candidate':
      has('predecessor_unknown')?'predecessor_unknown':
      ledger.attempts.some(x=>Number(x.nonce)>target)?'other_attempt_busy':
      has('orphaned_pending')?'orphaned_pending':
      has('outcome_unknown')?'outcome_unknown':
      m<target?'predecessor_busy':rows[0].reason;
    const review=result(account,rows);
    if(receiptEvent) proofs.set(review,{reader:snapshot,tip:ledger.tip,event:receiptEvent});
    return review;
  } catch(error) {
    return result(['overall_timeout','call_timeout','head_changed','competing_candidates'].includes(error?.reason)
      ?error.reason:'evidence_unavailable');
  }
}
module.exports={reconcile,verifiedReceipt};
