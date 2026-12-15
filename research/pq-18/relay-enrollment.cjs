'use strict';
const assert=require('node:assert/strict');
const e=require('../pq-01/node_modules/ethers');
const {address,word,uint}=require('./proofs.cjs');
const labels=['key0','key1','key2','epoch','controlNonce','pendingId','pendingConfig','readyAt','entered','spendNonce'];
// Ordered commitments over verified values, including physical slot indices.
function enrollment(en,proof) {
  const slots=labels.map(k=>uint(en.slots[k]));
  assert.equal(new Set(slots).size,labels.length);
  const values=slots.map(k=>proof.values[k]);
  const digest=e.keccak256(e.AbiCoder.defaultAbiCoder().encode(
    ['bytes32','address','bytes32','uint256','uint256[10]','uint256[10]','address','bytes32','address','bytes32','bytes32'],
    [e.id('Phil.PQ18.ProvedSlots.v1'),address(en.account),word(proof.codehash),proof.nonce,slots,values,
      address(en.verifier),word(en.verifierCodehash),address(en.token),word(en.tokenCodehash),word(en.profile)]));
  return {digest,nonce:String(proof.nonce),state:Object.fromEntries(labels.map((k,i)=>[k,String(values[i])]))};
}
module.exports={enrollment,labels:Object.freeze(labels)};
