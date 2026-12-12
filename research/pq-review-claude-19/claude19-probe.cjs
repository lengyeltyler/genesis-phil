'use strict';
// Claude review 19 independent probe for 72a9d5d. Disposable copy only.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const B=require('./exact-bytes.cjs'),C=require('./journal-v3-codec.cjs'),E=require('./journal-v3-envelope.cjs'),S=require('./journal-v3-stage.cjs');
const {create}=require('./assembler-fixtures.cjs'),{collect}=require('./observe.cjs');
const out={};const note=(k,v)=>{out[k]=v;console.log(k,JSON.stringify(v));};
const DUMP=path.join(os.homedir(),'rv19','dump');
const pad=b=>{const o=Buffer.alloc(B.MAX_BYTES,32);b.copy(o);return o;};
const deepFrozen=o=>Object.isFrozen(o)&&Object.values(o).every(v=>v===null||typeof v!=='object'||deepFrozen(v));
(async()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'claude19-'));try{
 const f=await create(root),{password,journal,source}=f;
 const scope={sourceSessionId:f.binding.sessionId,authorityStoreId:'8'.repeat(64),operationId:'1',binding:f.binding.trusted};
 const ctx={password,scope,storeId:crypto.randomBytes(32).toString('hex')};
 const trusted={...scope.binding,enrollment:f.binding.enrollment};
 const operation={hash:journal.hash,digest:journal.digest,relay:trusted.relay,relayNonce:'4',data:journal.data,method:'transfer',request:journal.request};
 Object.assign(source.operation,operation);
 const obs=prev=>collect({rpc:source.rpc,trusted,operation,signerCheckpoints:source.signerCheckpoints,previousInclusion:prev,now:'1000'});
 // Max-size images: padded parent, child derived from padded parent, then padded child.
 const r1=pad(C.begin(ctx,journal).bytes);source.include(1);
 const r2=pad(C.advance(r1,ctx,{trusted,observation:await obs(null)}).bytes);
 const rec2=E.unseal(E.RECORD,r2,ctx);source.tx=null;source.receipt=null;
 const r3=C.advance(r2,ctx,{trusted,observation:await obs({number:rec2.journal.lastInclusion.number,hash:rec2.journal.lastInclusion.hash})}).bytes;
 const stage=S.build(r1,r2,ctx);
 // 1. Five digests vs system sha256sum (written to dump for the shell).
 const snap=S.snapshotEvidence(stage,r3,r2,ctx);
 for(const [n,b] of Object.entries({stage,current:r3,temp:r2,before:r1,after:r2}))fs.writeFileSync(path.join(DUMP,n+'.bin'),b);
 fs.writeFileSync(path.join(DUMP,'digests.json'),JSON.stringify(snap.digests));
 note('max_stage',{stageBytes:stage.length,STAGE_BYTES:E.STAGE_BYTES,recordBytes:[r1.length,r2.length],snap:{label:snap.label,currentRelation:snap.currentRelation,tempRelation:snap.tempRelation},deepFrozen:deepFrozen(snap)});
 // 2. Each changed field.
 const base=S.snapshotEvidence(stage,r1,null,ctx);
 const rc=(st,cur,tmp,c=ctx,rv=base)=>{const r=S.recheck(rv,st,cur,tmp,c);return r.status+':'+r.changed.join(',');};
 const flip=b=>{const o=Buffer.from(b);o[o.length-1]^=1;return o;};
 const rs1=E.seal(E.RECORD,E.unseal(E.RECORD,r3,ctx),ctx),rs2=E.seal(E.RECORD,E.unseal(E.RECORD,r3,ctx),ctx);
 const stage2=S.build(r1,r2,ctx);
 const fl=JSON.parse(stage);fl.encrypted.tag=(fl.encrypted.tag[0]==='0'?'1':'0')+fl.encrypted.tag.slice(1);const damaged=Buffer.from(JSON.stringify(fl));
 const invalidReview=S.snapshotEvidence(damaged,r1,null,ctx);
 note('recheck',{
  identical:rc(stage,r1,null),
  distinctStageSameRecords:rc(stage2,r1,null),
  currentOneByte:rc(stage,flip(r1),null),
  currentToChild:rc(stage,r2,null),
  nullToEmptyTemp:rc(stage,r1,Buffer.alloc(0)),
  absentToChildTemp:rc(stage,r1,r2),
  childToTornTemp:rc(stage,r1,r2.subarray(0,100),ctx,S.snapshotEvidence(stage,r1,r2,ctx)),
  twoSealingsOfDescendant:(()=>{const a=S.snapshotEvidence(stage,rs1,null,ctx),b=S.snapshotEvidence(stage,rs2,null,ctx);return {sameDiagnostics:a.label===b.label&&a.currentRelation===b.currentRelation&&a.tempRelation===b.tempRelation,relation:a.currentRelation,recheck:rc(stage,rs2,null,ctx,a)};})(),
  unsupportedU8Current:rc(stage,new Uint8Array(r1),null),
  undefinedTemp:rc(stage,r1,undefined),
  oversizeStage:rc(Buffer.alloc(E.STAGE_BYTES+1),r1,null),
  changedContext:rc(stage,r1,null,{...ctx,storeId:'7'.repeat(64)}),
  failedStage:rc(damaged,r1,null),
  repeatedInvalidSameInputs:rc(damaged,r1,null,ctx,invalidReview),
  nullReview:rc(stage,r1,null,ctx,null),
  invalidReviewDigests:invalidReview.digests});
 // 3. snapshotEvidence refuses unsupported inputs.
 const thr=fn=>{try{fn();return 'returned';}catch(e){return 'threw';}};
 note('snapshot_refusals',{u8:thr(()=>S.snapshotEvidence(stage,new Uint8Array(r1),null,ctx)),undef:thr(()=>S.snapshotEvidence(stage,r1,undefined,ctx)),str:thr(()=>S.snapshotEvidence(stage,'x',null,ctx)),oversizeCurrent:thr(()=>S.snapshotEvidence(stage,Buffer.alloc(B.MAX_BYTES+1),null,ctx))});
 // 4. Input mutation after snapshot cannot alter the review; mutation between snapshot and recheck is stale.
 const sIn=Buffer.from(stage),cIn=Buffer.from(r1),rev=S.snapshotEvidence(sIn,cIn,null,ctx);const d0=JSON.stringify(rev.digests);cIn[0]^=1;
 note('mutation',{reviewUnchanged:JSON.stringify(rev.digests)===d0,recheckAfterMutation:rc(sIn,cIn,null,ctx,rev)});
 // 5. Trust in the supplied review: a hand-made review copying fresh values passes.
 const fresh=S.snapshotEvidence(stage,r3,null,ctx);const forged={label:fresh.label,currentRelation:fresh.currentRelation,tempRelation:fresh.tempRelation,digests:{...fresh.digests}};
 note('review_trust',{handMadeReviewAccepted:rc(stage,r3,null,ctx,forged)});
 // 6. Original behaviours.
 const dec=c=>{try{S.decode(stage,c,ctx);return 'decoded';}catch{return 'refused';}};
 note('compat',{decodeParent:dec(r1),decodeChild:dec(r2),assessInstall:[r1,r2,r3,null].map(c=>S.assessInstall(stage,c,ctx)),
  withTemp:[[r1,null],[r1,r2],[r2,r2],[r2,null],[r3,null],[null,null],[r1,Buffer.alloc(0)]].map(([c,t])=>{const r=S.assessWithTemp(stage,c,t,ctx);return `${r.label}|${r.currentRelation}|${r.tempRelation}`;})});
 // 7. KDF counts.
 let n=0;const orig=crypto.scryptSync;crypto.scryptSync=(...a)=>{n++;return orig(...a);};const k=fn=>{n=0;fn();return n;};
 note('kdf',{snapshotParent:k(()=>S.snapshotEvidence(stage,r1,null,ctx)),snapshotDescendant:k(()=>S.snapshotEvidence(stage,r3,null,ctx)),
  recheckParent:k(()=>S.recheck(base,stage,r1,null,ctx)),recheckDescendant:k(()=>S.recheck(fresh,stage,r3,null,ctx)),recheckDamaged:k(()=>S.recheck(base,damaged,r1,null,ctx)),recheckUnsupported:k(()=>S.recheck(base,stage,new Uint8Array(1),null,ctx))});
 crypto.scryptSync=orig;
 fs.writeFileSync(path.join(os.homedir(),'rv19','claude19-probe.json'),JSON.stringify(out,null,2));
}finally{fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
