'use strict';
// Only the EDR Osaka header and this lab's type-2 transactions are supported.
const assert=require('node:assert/strict');
const {Trie}=require('../pq-07/node_modules/@ethereumjs/trie');
const e=require('../pq-01/node_modules/ethers');
const {word,address,quantity,accountProof}=require('./proofs.cjs');
const integer=x=>BigInt(x)===0n?'0x':e.toBeHex(BigInt(x));
function header(b) {
  const fields=['parentHash','sha3Uncles','miner','stateRoot','transactionsRoot','receiptsRoot',
    'logsBloom','difficulty','number','gasLimit','gasUsed','timestamp','extraData','mixHash','nonce',
    'baseFeePerGas','withdrawalsRoot','blobGasUsed','excessBlobGas','parentBeaconBlockRoot','requestsHash'];
  const numeric=new Set(['difficulty','number','gasLimit','gasUsed','timestamp','baseFeePerGas','blobGasUsed','excessBlobGas']);
  const encoded=fields.map(k=>numeric.has(k)?integer(quantity(b[k])):b[k]);
  assert.equal(e.keccak256(e.encodeRlp(encoded)),word(b.hash));
}
async function body(b,read) {
  header(b);
  const txs=new Trie(),receipts=new Trie(),verified=new Map();
  for(const [i,t] of b.transactions.entries()) {
    const key=e.getBytes(e.encodeRlp(integer(i)));
    assert(quantity(t.type)===2n && quantity(t.transactionIndex)===BigInt(i));
    assert(t.blockHash===b.hash && t.blockNumber===b.number);
    assert.deepEqual(t.accessList,[]);
    const signed=e.Transaction.from({type:2,chainId:quantity(t.chainId),nonce:Number(quantity(t.nonce)),
      gasLimit:quantity(t.gas),maxFeePerGas:quantity(t.maxFeePerGas),maxPriorityFeePerGas:quantity(t.maxPriorityFeePerGas),
      to:address(t.to),value:quantity(t.value),data:t.input,accessList:[],
      signature:{r:e.toBeHex(quantity(t.r),32),s:e.toBeHex(quantity(t.s),32),yParity:Number(quantity(t.v))}});
    assert.equal(signed.hash,word(t.hash));
    assert.equal(address(signed.from),address(t.from));
    await txs.put(key,e.getBytes(signed.serialized));
    const r=await read('eth_getTransactionReceipt',t.hash);
    assert(r.transactionHash===t.hash && r.transactionIndex===t.transactionIndex && r.blockHash===b.hash &&
      r.blockNumber===b.number && quantity(r.type)===2n && quantity(r.status)<=1n);
    assert(Array.isArray(r.logs) && r.logs.length<=256);
    const logs=r.logs.map(l=>[address(l.address),l.topics.map(word),l.data]);
    const value=e.encodeRlp([integer(r.status),integer(quantity(r.cumulativeGasUsed)),r.logsBloom,logs]);
    await receipts.put(key,e.getBytes('0x02'+value.slice(2)));
    verified.set(t.hash,r);
  }
  assert.equal(e.hexlify(txs.root()),word(b.transactionsRoot));
  assert.equal(e.hexlify(receipts.root()),word(b.receiptsRoot));
  return verified;
}
async function accountAt(b,en,read) {
  const slots=[en.slots.controlNonce,en.slots.spendNonce];
  const p=await read('eth_getProof',en.account,slots.map(n=>e.toBeHex(BigInt(n),32)),b.number);
  assert(Buffer.byteLength(JSON.stringify(p))<=2097152);
  const a=await accountProof(b.stateRoot,en.account,p,slots);
  assert.equal(a.codehash,en.accountCodehash);
  return slots.map(k=>String(a.values[k]));
}
module.exports={body,header,accountAt};
