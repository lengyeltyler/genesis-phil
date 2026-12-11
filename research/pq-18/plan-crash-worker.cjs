'use strict';
// Test worker: disposable public metadata only. No transaction execution.
const path=require('node:path'),P=require('./plan-store.cjs'),L=require('../pq-17/lock.cjs'),R=require('./plan-lock-recovery.cjs');
const [dir,mode,point]=process.argv.slice(2),hex=n=>n.toString(16).padStart(64,'0'),word=n=>'0x'+hex(n);
const context={sourceSessionId:hex(1),bindingFingerprint:hex(2),evidenceFingerprint:hex(3),operationId:'1',originalHash:word(4),digest:word(5),journalFingerprint:hex(6),epoch:'0',nonce:'7',validUntil:'1200',head:{number:'10',hash:word(10),stateRoot:word(11),timestamp:'1000'},signers:[0,2].map(slot=>({slot,revision:'3',stateFingerprint:hex(20+slot),witnessFingerprint:hex(30+slot),checkpoint:{number:'9',hash:word(9)}}))};
if(mode==='guard'){L._test.hooks.afterAcquire=({lockPath})=>{if(path.basename(lockPath)==='recovery.guard')process.exit(92);};P.open(dir);}
else if(mode==='service-publication'){L._test.hooks.afterPublish=({target})=>{if(path.basename(target)==='service.lock')process.exit(92);};P.open(dir);}
else if(mode==='quarantine'){const p=R.reviewLocks(dir);L._test.hooks.afterMove=()=>process.exit(93);R.quarantine(dir,{reviewId:p.id,confirmation:'QUARANTINE-PLAN-LOCKS '+p.id});}
else if(mode==='guard-takeover'){const p=R.reviewGuard(dir);L._test.hooks.afterTakeoverMarker=()=>process.exit(94);R.takeOverGuard(dir,{reviewId:p.id,confirmation:'TAKEOVER-PLAN-GUARD '+p.id});}
else{
  const s=P.open(dir);
  if(mode==='live'){process.send({ready:true});setInterval(()=>{},1000);}
  else{
    let r,replacePlanId=null;const consuming=mode==='consume'||mode==='history-consume';
    if(mode.startsWith('history-')){const first=s.prepare({action:'review_exact_retry',context,now:1000});s.consume({operationId:'1',planId:first.plan.id,confirmation:'CONSUME-NO-EXECUTION '+first.plan.id,currentContext:context,now:1001});replacePlanId=first.plan.id;}
    if(consuming)r=s.prepare({action:'review_exact_retry',context,now:1000,replacePlanId});
    P._test.hooks[point]=()=>process.exit(91);
    if(consuming)s.consume({operationId:'1',planId:r.plan.id,confirmation:'CONSUME-NO-EXECUTION '+r.plan.id,currentContext:context,now:1001});
    else s.prepare({action:'review_exact_retry',context,now:1000,replacePlanId});
    throw Error('expected exit hook did not run');
  }
}
