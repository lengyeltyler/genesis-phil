'use strict';
// Read-only structural journal validation copied from PQ-17; no broadcast exports.
const assert=require('node:assert/strict');
const req=require('node:module').createRequire(require('node:path').join(__dirname,'../pq-01/package.json')),e=req('ethers');
const schema='Phil.PQ11.SubmissionJournal.v1';
function validateLegacy(r,trusted){
 assert.equal(r.schema,schema);assert.deepEqual(r.binding,trusted,'trusted lab binding mismatch');
 assert(['transfer','revokeSpend'].includes(r.method));assert(/^0x[0-9a-f]{64}$/.test(r.digest));
 const tx=e.Transaction.from(r.raw);assert(tx.isSigned(),'unsigned transaction');assert.equal(e.keccak256(r.raw),r.hash);assert.equal(tx.hash,r.hash);
 assert.equal(tx.chainId,31337n);assert.equal(tx.to.toLowerCase(),trusted.account);assert.equal(tx.from.toLowerCase(),trusted.relay);assert.equal(tx.value,0n);assert.equal(tx.type,0);assert.equal(tx.gasLimit,16777216n);
 assert.equal(tx.data,r.data,'transaction payload mismatch');
 const iface=new e.Interface(trusted.abi),decoded=iface.decodeFunctionData(r.method,r.data),frag=iface.getFunction(r.method);
 assert.deepEqual(Object.fromEntries(frag.inputs[0].components.map((x,i)=>[x.name,typeof decoded[0][i]==='bigint'?decoded[0][i].toString():decoded[0][i].toLowerCase()])),r.request,'request differs from signed calldata');
 assert(['submission_unknown','submitted','confirmed_local','confirmed_failed_local','reverted_local','reorged'].includes(r.state));
 assert(typeof r.observed==='boolean');return r;
}

function validate(r,trusted){return r.schema==='Phil.PQ18.ObservationJournal.v1'?require('./inclusion-journal.cjs').validate(r,trusted):validateLegacy(r,trusted);}
module.exports={validate,validateLegacy};
