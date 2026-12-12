'use strict';
// Claude review 20 independent probe for 41cea9f. Disposable copy only; no filesystem lock or recovery.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const B=require('./exact-bytes.cjs'),C=require('./journal-v3-codec.cjs'),E=require('./journal-v3-envelope.cjs'),S=require('./journal-v3-stage.cjs');
const OLD=require('./journal-v3-stage-72a9d5d.cjs');
const {create}=require('./assembler-fixtures.cjs'),{collect}=require('./observe.cjs');
const OUT=process.argv[2];
const out={};const note=(k,v)=>{out[k]=v;console.log(k,JSON.stringify(v));};
const thr=fn=>{try{const r=fn();return 'returned:'+(typeof r==='string'?r:typeof r);}catch(e){return 'threw';}};
(async()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'claude20-'));try{
 const f=await create(root),{password,journal,source}=f;
 const scope={sourceSessionId:f.binding.sessionId,authorityStoreId:'8'.repeat(64),operationId:'1',binding:f.binding.trusted};
 const ctx={password,scope,storeId:crypto.randomBytes(32).toString('hex')};
 const trusted={...scope.binding,enrollment:f.binding.enrollment};
 const operation={hash:journal.hash,digest:journal.digest,relay:trusted.relay,relayNonce:'4',data:journal.data,method:'transfer',request:journal.request};
 Object.assign(source.operation,operation);
 const obs=prev=>collect({rpc:source.rpc,trusted,operation,signerCheckpoints:source.signerCheckpoints,previousInclusion:prev,now:'1000'});
 const r1=C.begin(ctx,journal).bytes;source.include(1);
 const r2=C.advance(r1,ctx,{trusted,observation:await obs(null)}).bytes;
 const rec2=E.unseal(E.RECORD,r2,ctx);source.tx=null;source.receipt=null;
 const r3=C.advance(r2,ctx,{trusted,observation:await obs({number:rec2.journal.lastInclusion.number,hash:rec2.journal.lastInclusion.hash})}).bytes;
 const stage=S.build(r1,r2,ctx);

 // 1. Schema exports and context digest inputs (Python recomputes independently from this dump).
 note('exports',{frozenE:Object.isFrozen(E),frozenC:Object.isFrozen(C),DOMAIN:E.DOMAIN,envelope:E.RECORD,record:C.RECORD,stage:E.STAGE,
  stageExports:Object.keys(S)});
 const review=S.snapshotEvidence(stage,r1,null,ctx);
 const weird={'｡':1,'\u{1F600}':2,a:{z:[1,{y:'é',b:null}],A:true},'é':'x'};
 const weirdCtx={scope:weird,storeId:'ab'.repeat(32)};
 const weirdDigest=S.snapshotEvidence(Buffer.from('x'),null,null,weirdCtx).contextDigest;
 note('context_inputs',{scope,storeId:ctx.storeId,contextDigest:review.contextDigest,weirdScope:weird,weirdStoreId:weirdCtx.storeId,weirdDigest});

 // 2. Context boundaries.
 const dig=c=>{try{return S.snapshotEvidence(Buffer.from('x'),null,null,c).contextDigest;}catch{return 'threw';}};
 const base=review.contextDigest;
 const rev=Object.fromEntries(Object.entries(scope).reverse());
 note('context_boundaries',{
  noPassword:dig({scope,storeId:ctx.storeId})===base,
  otherPassword:dig({...ctx,password:'x'})===base,
  extraContextField:dig({...ctx,note:'ignored'})===base,
  reorderedScope:dig({...ctx,scope:rev})===base,
  nestedReorder:dig({...ctx,scope:{...scope,binding:Object.fromEntries(Object.entries(scope.binding).reverse())}})===base,
  scopeValueChange:dig({...ctx,scope:{...scope,operationId:'2'}})!==base,
  numberVsString:dig({...ctx,scope:{...scope,operationId:1}})!==base,
  storeIdUpper:dig({...ctx,storeId:ctx.storeId.toUpperCase()}),
  storeId63:dig({...ctx,storeId:ctx.storeId.slice(1)}),
  storeIdNumber:dig({...ctx,storeId:7}),
  nullContext:dig(null),
  dateVsEmptyObject:dig({...ctx,scope:{d:new Date(0)}})===dig({...ctx,scope:{d:{}}}),
  undefinedVsMissing:dig({...ctx,scope:{...scope,x:undefined}})===base,
  oversizeScope:dig({...ctx,scope:{big:'x'.repeat(B.MAX_BYTES)}}),
  recheckBadStoreId:S.recheck(review,stage,r1,null,{...ctx,storeId:'Z'.repeat(64)}),
  recheckPasswordOnly:S.recheck(review,stage,r1,null,{...ctx,password:'x'}),
  recheckPasswordOnlyAndUndefinedTemp:S.recheck(review,stage,r1,undefined,{...ctx,password:'x'})});

 // 3. Exact-byte behaviour unchanged vs 72a9d5d on identical inputs.
 const flip=b=>{const o=Buffer.from(b);o[o.length-1]^=1;return o;};
 const fl=JSON.parse(stage);fl.encrypted.tag=(fl.encrypted.tag[0]==='0'?'1':'0')+fl.encrypted.tag.slice(1);const damaged=Buffer.from(JSON.stringify(fl));
 const cases=[[stage,r1,null],[stage,r1,r2],[stage,r2,r2],[stage,r2,null],[stage,r3,null],[stage,null,null],[stage,r1,Buffer.alloc(0)],
  [stage,Buffer.alloc(0),null],[stage,flip(r1),null],[stage,r1,r2.subarray(0,50)],[damaged,r1,null]];
 const strip=({contextDigest,...x})=>x;
 const sameSnapshots=cases.every(([s,c,t])=>JSON.stringify(strip(S.snapshotEvidence(s,c,t,ctx)))===JSON.stringify(OLD.snapshotEvidence(s,c,t,ctx)));
 let sameRechecks=0,total=0;
 for(const [s0,c0,t0] of cases)for(const [s,c,t] of cases){
  const nr=S.recheck(S.snapshotEvidence(s0,c0,t0,ctx),s,c,t,ctx),or=OLD.recheck(OLD.snapshotEvidence(s0,c0,t0,ctx),s,c,t,ctx);
  total++;if(JSON.stringify(nr)===JSON.stringify(or))sameRechecks++;}
 const unsupported=[[stage,new Uint8Array(r1),null],[stage,r1,undefined],[Buffer.alloc(E.STAGE_BYTES+1),r1,null]];
 const sameUnsupported=unsupported.every(([s,c,t])=>JSON.stringify(S.recheck(review,s,c,t,ctx))===JSON.stringify(OLD.recheck(OLD.snapshotEvidence(stage,r1,null,ctx),s,c,t,ctx)));
 note('exact_bytes_vs_72a9d5d',{snapshotsIdenticalExceptContextDigest:sameSnapshots,cases:cases.length,rechecksIdentical:`${sameRechecks}/${total}`,unsupportedIdentical:sameUnsupported,
  oldLowLevelForgedStillAccepted:S.recheck({...strip(review),contextDigest:review.contextDigest,digests:{...review.digests}},stage,r1,null,ctx).status});

 // 4. Session boundary.
 const raw=()=>({stage,current:r1,temp:null,context:ctx});
 const sess={};
 sess.fresh=S.openReviewSession(raw).decide();
 { // dishonest cached source: returns first observation forever while "disk" changes.
   const disk={current:r1};const cached=raw();
   const s=S.openReviewSession(()=>cached);disk.current=flip(r1);
   sess.cachedSourceIgnoresDiskChange=s.decide(); }
 { const a=S.openReviewSession(raw),b=S.openReviewSession(raw);sess.twoConcurrentSessions=[a.decide(),b.decide()]; }
 { let reads={};const obj={};for(const k of ['stage','current','temp','context'])Object.defineProperty(obj,k,{enumerable:true,get(){reads[k]=(reads[k]||0)+1;return raw()[k];}});
   const s=S.openReviewSession(()=>obj);const r=s.decide();sess.getterReadsPerField={result:r,reads}; }
 { let s,inner;const obj={stage,temp:null,context:ctx};Object.defineProperty(obj,'current',{enumerable:true,get(){if(s)inner=s.decide();return r1;}});
   s=S.openReviewSession(()=>obj);sess.getterReentry={outer:s.decide(),inner}; }
 sess.symbolKeyAtOpen=thr(()=>S.openReviewSession(()=>({...raw(),[Symbol('x')]:1})));
 { let extra=false;const s=S.openReviewSession(()=>extra?{...raw(),[Symbol('x')]:1}:raw());extra=true;sess.symbolKeyAtDecide=s.decide(); }
 sess.asyncObserver=thr(()=>S.openReviewSession(async()=>raw()));
 sess.inheritedKeys=thr(()=>S.openReviewSession(()=>Object.create(raw())));
 sess.arrayObserved=thr(()=>S.openReviewSession(()=>[stage,r1,null,ctx]));
 sess.throwingObserverAtOpen=thr(()=>S.openReviewSession(()=>{throw Error('x');}));
 sess.badStoreIdAtOpen=thr(()=>S.openReviewSession(()=>({...raw(),context:{...ctx,storeId:'Z'.repeat(64)}})));
 { let c=ctx;const s=S.openReviewSession(()=>({...raw(),context:c}));c={...ctx,storeId:'Z'.repeat(64)};sess.badStoreIdAtDecide=s.decide(); }
 { let c=ctx;const s=S.openReviewSession(()=>({...raw(),context:c}));c={...ctx,password:'x'};sess.passwordChangeAtDecide=s.decide(); }
 { let c=ctx;const s=S.openReviewSession(()=>({...raw(),context:c}));c={...ctx,scope:rev};sess.reorderedScopeAtDecide=s.decide(); }
 { let c=ctx;const s=S.openReviewSession(()=>({...raw(),context:c}));c={...ctx,note:'extra'};sess.extraContextFieldAtDecide=s.decide(); }
 { const s=S.openReviewSession(raw);const d=s.decide;sess.detachedDecide=d(); }
 { const s=S.openReviewSession(raw);sess.decideUndefinedArg=[s.decide(undefined),s.decide()]; }
 { const s=S.openReviewSession(raw);sess.handle={frozen:Object.isFrozen(s),keys:Reflect.ownKeys(s).map(String),proto:Object.getPrototypeOf(s)===Object.prototype,decideNonEnumerableProps:Object.getOwnPropertyNames(s.decide)}; }
 sess.extraArgOpen=thr(()=>S.openReviewSession(raw,undefined));
 sess.labels={parent:S.openReviewSession(raw).decide(),child:S.openReviewSession(()=>({...raw(),current:r2})).decide(),descendant:S.openReviewSession(()=>({...raw(),current:r3})).decide(),
  missing:S.openReviewSession(()=>({...raw(),current:null})).decide(),tempChild:S.openReviewSession(()=>({...raw(),temp:r2})).decide(),tempTorn:S.openReviewSession(()=>({...raw(),temp:r2.subarray(0,9)})).decide(),
  invalid:S.openReviewSession(()=>({...raw(),stage:damaged})).decide()};
 { // restoration limitation via context: change then restore before decide
   const data=raw();const s=S.openReviewSession(()=>data);data.context={...ctx,storeId:'7'.repeat(64)};data.context=ctx;sess.contextRestoreInvisible=s.decide(); }
 note('session',sess);

 // 5. KDF counts.
 let n=0;const orig=crypto.scryptSync;crypto.scryptSync=(...a)=>{n++;return orig(...a);};
 const k=fn=>{n=0;fn();return n;};
 let sp,sd;
 note('kdf',{contextDigestOnly:k(()=>S.snapshotEvidence(Buffer.from('x'),null,null,ctx)),
  openParent:k(()=>{sp=S.openReviewSession(raw);}),decideParent:k(()=>sp.decide()),
  openDescendant:k(()=>{sd=S.openReviewSession(()=>({...raw(),current:r3}));}),decideDescendant:k(()=>sd.decide()),
  openDamaged:k(()=>S.openReviewSession(()=>({...raw(),stage:damaged}))),consumedDecide:k(()=>sp.decide())});
 crypto.scryptSync=orig;
 fs.writeFileSync(OUT,JSON.stringify(out,null,2));
}finally{fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
