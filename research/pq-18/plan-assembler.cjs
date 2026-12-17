'use strict';
// Disconnected read-only evidence orchestration. No signing/send/mining callbacks.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {inspectEvidence}=require('./coordinator-evidence.cjs'),{collect}=require('./observe.cjs'),{decide}=require('./decision.cjs');
const Authority=require('./plan-authority.cjs');
const P=require('./plan-store.cjs'),{freeze}=require('./proofs.cjs');
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const fingerprint=x=>crypto.createHash('sha256').update(canonical(x)).digest('hex');
function fields(o,required,optional=[]){assert(o&&typeof o==='object'&&!Array.isArray(o));assert(required.every(k=>Object.hasOwn(o,k)));assert(Object.keys(o).every(k=>required.includes(k)||optional.includes(k)));}
function opId(id){assert(typeof id==='string'&&/^[1-9][0-9]*$/.test(id)&&BigInt(id)<=10000n);}
function refusal(reason){return freeze({schema:'Phil.PQ18.Assembly.v1',status:'blocked',reason,executable:false});}
function open(options){
  fields(options,['storeDirectory','directory','password','binding','signerPasswords','rpc','clock']);
  const {storeDirectory,directory,password,rpc,clock}=options;
  const binding=structuredClone(options.binding),signerPasswords=structuredClone(options.signerPasswords);
  assert(typeof rpc==='function'&&typeof clock==='function');
  const bindingFingerprint=fingerprint(binding),store=P.open(storeDirectory),issued=new Map();let busy=false,closed=false;
  try{assert.equal(store.metadata().sourceSessionId,binding.sessionId);Authority.check({directory,binding,storeDirectory,storeId:store.metadata().storeId});}catch(e){store.close();throw e;}
  const time=()=>{const n=clock();assert(Number.isSafeInteger(n)&&n>=0);return n;};
  async function derive(operationId){
    const authority={storeDirectory,storeId:store.metadata().storeId};
    Authority.check({directory,binding,...authority});
    const query={directory,password,binding,signerPasswords,operationId,authority};
    const before=await inspectEvidence(query);
    if(before.status!=='ok'||!before.coordinatorComplete)return refusal('offline_evidence_unavailable');
    const selected=before.selected;
    if(!selected)return refusal('selected_submission_missing');
    if(selected.missingPreviousInclusion)return refusal('previous_inclusion_unavailable');
    if(selected.signingSlots.some(slot=>!before.signers.some(s=>s.slot===slot)))return refusal('signing_slot_evidence_missing');
    const trusted={...binding.trusted,enrollment:binding.enrollment};
    const observation=await collect({rpc,trusted,operation:selected.observation,previousInclusion:selected.previousInclusion,
      signerCheckpoints:before.signers.map(s=>s.checkpoint),now:String(time())});
    // Never accept snapshots, collector functions, decisions or fingerprints from API callers.
    const after=await inspectEvidence(query);
    Authority.check({directory,binding,...authority});
    if(after.status!=='ok'||before.snapshotFingerprint!==after.snapshotFingerprint||canonical(before.selected)!==canonical(after.selected))return refusal('offline_evidence_changed');
    if(observation.status!=='ok')return refusal('chain_observation_unavailable');
    const now=time(),r=selected.request;
    const operation={method:selected.method,epoch:r.epoch,nonce:r.nonce,validAfter:r.validAfter,validUntil:r.validUntil,
      digest:selected.digest,configuration:selected.configuration,signingSlots:selected.signingSlots,relayNonce:selected.observation.relayNonce};
    // If H has not consumed lower relay nonces, treat them as unresolved. This is
    // not an account-wide dependency release policy or a pending-pool observation.
    const lowerRelayUnresolved=BigInt(observation.state.relayNonce)<BigInt(operation.relayNonce);
    const decision=decide({observation,operation,intents:after,now:String(now),pendingRelay:observation.pendingRelay,relayCoverageUnavailable:observation.relayCoverageUnavailable!==false || observation.pendingRelay==='unknown',lowerRelayUnresolved});
    const context={sourceSessionId:binding.sessionId,bindingFingerprint,evidenceFingerprint:after.snapshotFingerprint,operationId,
      originalHash:selected.observation.hash,digest:selected.digest,journalFingerprint:selected.journalFingerprint,
      epoch:r.epoch,nonce:r.nonce,validUntil:r.validUntil,head:observation.head,
      signers:after.signers.map(s=>({slot:s.slot,revision:s.revision,stateFingerprint:s.stateFingerprint,witnessFingerprint:s.witnessFingerprint,
        checkpoint:{number:s.checkpoint.number,hash:s.checkpoint.hash}})).sort((a,b)=>a.slot-b.slot)};
    return freeze({schema:'Phil.PQ18.Assembly.v1',status:'assessed',executable:false,decision,context,now});
  }
  async function serial(fn){if(closed)return refusal('assembler_closed');if(busy)return refusal('assembler_busy');busy=true;
    try{return await fn();}catch{return refusal('assembly_refused');}finally{busy=false;}}
  const ready=a=>a.status==='assessed'&&['review_exact_retry','review_revocation'].includes(a.decision.action);
  return Object.freeze({
    inspect:args=>serial(async()=>{fields(args,['operationId']);opId(args.operationId);return derive(args.operationId);}),
    prepare:args=>serial(async()=>{
      fields(args,['operationId'],['replacePlanId']);opId(args.operationId);
      const a=await derive(args.operationId);if(!ready(a))return a;
      const record=store.prepare({action:a.decision.action,context:a.context,now:a.now,replacePlanId:args.replacePlanId??null});
      issued.set(args.operationId,record.plan.id);
      return freeze({schema:'Phil.PQ18.Assembly.v1',status:'prepared',executable:false,planId:record.plan.id,operationId:args.operationId});
    }),
    consume:args=>serial(async()=>{
      fields(args,['operationId','planId','confirmation']);opId(args.operationId);
      // Re-run both acquisition and decision even for an externally fabricated ID.
      const a=await derive(args.operationId);if(!ready(a))return a;
      assert.equal(issued.get(args.operationId),args.planId,'plan not issued by this assembler session');
      const record=store.read(args.operationId);assert(record&&record.plan.id===args.planId);
      assert.equal(record.plan.action,a.decision.action,'derived action changed');assert.deepEqual(record.plan.context,a.context,'derived context changed');
      const result=store.consume({operationId:args.operationId,planId:args.planId,confirmation:args.confirmation,currentContext:a.context,now:a.now});
      issued.delete(args.operationId);return result;
    }),
    close:()=>{assert(!busy&&!closed);store.close();issued.clear();closed=true;}
  });
}
module.exports={open};
