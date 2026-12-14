'use strict';
// Test-only, private EDR chain, one fresh key. Never accepts caller keys or raw payloads.
const assert=require('node:assert/strict');
const e=require('../pq-01/node_modules/ethers');
const {openLedger,anchorFor,operationDigest}=require('./relay-ledger.cjs');
const {reconcile}=require('./relay-reconcile.cjs');

function freshRelay() {
  const key=e.Wallet.createRandom(),relay=key.address.toLowerCase();
  let tip=null,anchor,book,parent,busy=false;
  // The parent lab retains the tip across writer reopen. Losing this object
  // loses the entire experiment. There is no import or reset operation.
  const witness=Object.freeze({
    check(header,actual) {
      assert.deepEqual(header,anchor);
      assert(tip && tip===actual,'witness mismatch');
    },
    advance(previous,next) {
      assert.equal(previous,tip);
      tip=next;
    }
  });
  function start(root,observation,scope) {
    assert(!anchor);
    const a=anchorFor(observation,scope);
    assert(a.relay===relay && a.floor==='0' && a.account===e.toBeHex(100,20));
    assert.equal(scope.trusted.enrollment.accountCodehash,e.keccak256('0x60006000fd'));
    assert(observation.state.nonce==='0' && !observation.state.pending && !observation.state.entered);
    anchor=a;
    parent=root;
    book=openLedger(parent,anchor,true,witness);
  }
  function close() {
    assert(!busy && book);
    try { book.close(); } finally { book=null; }
  }
  function reopen() {
    assert(!busy && !book && tip);
    book=openLedger(parent,anchor,false,witness);
    assert(book.snapshot().events.at(-1)?.kind!=='reservation','interrupted reservation');
  }
  async function prepare(operation,observation,scope) {
    assert(!busy && book);
    busy=true;
    try {
      const current=anchorFor(observation,scope), before=book.snapshot();
      for(const k of ['relay','account','chain','genesis','enrollment']) assert.equal(current[k],anchor[k]);
      assert(current.floor===String(before.attempts.length) && before.events.at(-1)?.kind!=='reservation');
      assert(!observation.state.pending && !observation.state.entered && observation.state.nonce==='0');
      const tx=e.Transaction.from({type:2,chainId:31337,nonce:before.attempts.length,
        gasLimit:60000n,maxFeePerGas:3000000000n,maxPriorityFeePerGas:1000000000n,
        to:anchor.account,value:0,data:operationDigest(operation)});
      book.reserve(tx.unsignedSerialized,operation);
      const raw=await key.signTransaction(tx);
      const hash=book.record(raw,operation,null,observation,scope);
      return Object.freeze({hash,raw});
    } finally { busy=false; }
  }
  function inspect(rpc,observation,scope,target) {
    assert(book && !busy);
    return reconcile({rpc,snapshot:book.snapshot,observation,scope,target});
  }
  return Object.freeze({relay,start,close,reopen,prepare,inspect});
}
module.exports={freshRelay};
