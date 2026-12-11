'use strict';
// Pure disconnected journal transitions. No disk writer, signing or network API.
const assert=require('node:assert/strict'),{validateLegacy}=require('./journal-check.cjs'),{isCollectedFor}=require('./observe.cjs');
const {e}=require('./evidence-encoding.cjs'),{freeze,uint,word}=require('./proofs.cjs');
const SCHEMA='Phil.PQ18.ObservationJournal.v1',MAX_BYTES=2*1024*1024;
const outcomes={included_success_local:'confirmed_local',included_asset_failed_local:'confirmed_failed_local',included_reverted_local:'reverted_local'};
function exact(o,keys){assert(o&&typeof o==='object'&&!Array.isArray(o));assert.deepEqual(Object.keys(o).sort(),keys.split(' ').sort());}
function receipt(last){return {blockNumber:e.toQuantity(BigInt(last.number)),blockHash:last.hash,status:last.outcome==='included_reverted_local'?'0x0':'0x1'};}
function validate(r,binding){
 assert(Buffer.byteLength(JSON.stringify(r))<=MAX_BYTES);
 exact(r,'schema binding raw hash data method request digest state observed receipt lastInclusion executable');assert.equal(r.schema,SCHEMA);assert.equal(r.executable,false);
 validateLegacy({...r,schema:'Phil.PQ11.SubmissionJournal.v1',state:r.state==='observation_uncertain'?'reorged':r.state},binding);
 const last=r.lastInclusion;
 if(last===null){assert.equal(r.observed,false);assert.equal(r.receipt,null);assert(['submission_unknown','submitted'].includes(r.state));}
 else{exact(last,'number hash transactionHash outcome');uint(last.number);word(last.hash);assert.equal(last.transactionHash,r.hash);assert(Object.hasOwn(outcomes,last.outcome));assert(r.method==='transfer'||last.outcome!=='included_asset_failed_local');assert.equal(r.observed,true);
  if(['reorged','observation_uncertain'].includes(r.state))assert.equal(r.receipt,null);
  else{assert.equal(r.state,outcomes[last.outcome]);assert.deepEqual(r.receipt,receipt(last));}
 }
 return r;
}
function begin(legacy,binding){
 validateLegacy(legacy,binding);
 // No historical inclusion can be reconstructed from a lost or unbound receipt.
 assert(['submission_unknown','submitted'].includes(legacy.state)&&legacy.observed===false&&legacy.receipt===null,'legacy inclusion requires separate review');
 const r={...structuredClone(legacy),schema:SCHEMA,lastInclusion:null,executable:false};validate(r,binding);return freeze(r);
}
function advance(record,{trusted,observation}){
 const {enrollment,...binding}=trusted;assert.equal(enrollment.account,binding.account);assert.equal(enrollment.accountCodehash,binding.accountCodehash);const r=structuredClone(validate(record,binding));
 const operation={hash:r.hash,digest:r.digest,relay:binding.relay,relayNonce:String(e.Transaction.from(r.raw).nonce),data:r.data,method:r.method,request:r.request};
 const previousInclusion=r.lastInclusion?{number:r.lastInclusion.number,hash:r.lastInclusion.hash}:null;
 assert(isCollectedFor(observation,{trusted,operation,previousInclusion}),'observation scope/provenance mismatch');assert.equal(observation.status,'ok');
 const inclusion=observation.inclusion;
 if(Object.hasOwn(outcomes,inclusion.status)){
  const hit=inclusion.receipt;assert.equal(hit.transactionHash,r.hash);
  r.lastInclusion={number:hit.number,hash:hit.hash,transactionHash:r.hash,outcome:inclusion.status};r.observed=true;r.state=outcomes[inclusion.status];r.receipt=receipt(r.lastInclusion);
 }else if(r.lastInclusion){
  assert(['orphaned_local','missing_after_observation'].includes(inclusion.status));
  r.state=inclusion.status==='orphaned_local'&&BigInt(observation.head.number)>=BigInt(r.lastInclusion.number)?'reorged':'observation_uncertain';r.receipt=null;
 }else{assert.equal(inclusion.status,'not_observed');r.state='submission_unknown';r.receipt=null;}
 validate(r,binding);return freeze(r);
}
module.exports={SCHEMA,MAX_BYTES,validate,begin,advance};
