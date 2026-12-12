'use strict';
// Claude review 21 independent probe for b7de409. Disposable copy only; simulated holds; no filesystem lock or recovery.
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const B=require('./exact-bytes.cjs'),E=require('./journal-v3-envelope.cjs'),C=require('./journal-v3-codec.cjs'),S=require('./journal-v3-stage.cjs');
const BUNDLE_PATH=require.resolve('./journal-v3-bundle.cjs');
const {createModel}=require(BUNDLE_PATH);
const {create}=require('./assembler-fixtures.cjs'),{collect}=require('./observe.cjs');
const [OUT,DUMP]=process.argv.slice(2);
const out={};const note=(k,v)=>{out[k]=v;console.log(k,JSON.stringify(v).slice(0,900));};
const bytes=x=>Buffer.from(JSON.stringify(x));
const file=(name,value)=>({name,type:'regular',value});
const absent=name=>({name,type:'error',value:'ENOENT'});
const roots={source:'/source',authority:'/plans',store:'/sealed'};
const marker='source/pq18-plan-authority.json',reg='source/pq18-journal-registry/1.json';
const exported='source/pq18-journal-snapshots/1.json',temp='store/record.json.staging';
const current='store/record.json',stageName='store/transaction.staging';
const locks=['source/recovery.guard','source/service.lock','store/recovery.guard','store/journal.lock'];
const res=fn=>{try{const r=fn();return r&&r.status?(r.status+(r.reason?':'+r.reason:'')+(r.label?':'+r.label:'')):'returned';}catch(e){return 'threw:'+e.message.slice(0,40);}};
(async()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'claude21-'));try{
 const {binding,journal,password,source}=await create(root);
 const sourceSessionId=binding.sessionId,authorityStoreId='a'.repeat(64),operationId='1';
 const storeId=crypto.randomBytes(32).toString('hex');
 const scope={sourceSessionId,authorityStoreId,operationId,binding:binding.trusted};
 const context={password,scope,storeId};
 const trusted={...binding.trusted,enrollment:binding.enrollment};
 const operation={hash:journal.hash,digest:journal.digest,relay:trusted.relay,relayNonce:'4',data:journal.data,method:'transfer',request:journal.request};
 Object.assign(source.operation,operation);
 const obs=prev=>collect({rpc:source.rpc,trusted,operation,signerCheckpoints:source.signerCheckpoints,previousInclusion:prev,now:'1000'});
 const before=C.begin(context,journal).bytes;source.include(1);
 const after=C.advance(before,context,{trusted,observation:await obs(null)}).bytes;
 const rec2=E.unseal(E.RECORD,after,context);source.tx=null;source.receipt=null;
 const third=C.advance(after,context,{trusted,observation:await obs({number:rec2.journal.lastInclusion.number,hash:rec2.journal.lastInclusion.hash})}).bytes;
 const stage=S.build(before,after,context);
 const owner=(name,i,extra={})=>bytes({schema:'Phil.PQ17.LockOwner.v1',purpose:'pq18-review-model',lock:name.split('/')[1],instance:String(i).repeat(32),platform:'darwin',hostId:'fixture-host',bootId:'fixture-boot',pidNamespace:'',pid:123,processStart:'fixture',createdAt:'2026-12-12T00:00:00Z',...extra});
 const rows=[file('source/metadata.json',bytes(binding)),
  file(marker,bytes({schema:'Phil.PQ18.PlanAuthority.v1',sourceSessionId,sourceDirectory:roots.source,storeDirectory:roots.authority,storeId:authorityStoreId})),
  file('authority/metadata.json',bytes({schema:'Phil.PQ18.Session.v2',kind:'disconnected-plan-store',sourceSessionId,storeId:authorityStoreId})),
  file(reg,bytes({schema:'Phil.PQ18.JournalRegistration.v2',sourceSessionId,authorityStoreId,operationId,directory:roots.store,storeId})),
  file(exported,before),file('store/metadata.json',bytes({schema:'Phil.PQ18.ModelStore.v1',sourceSessionId,authorityStoreId,operationId,storeId})),
  file(stageName,stage),file(current,before),absent(temp),...locks.map((n,i)=>file(n,owner(n,i)))];
 const mk=(patch=()=>{})=>{const state={context:structuredClone(context),inventory:rows.map(r=>({...r,value:Buffer.isBuffer(r.value)?Buffer.from(r.value):r.value}))};patch(state);return state;};
 const get=(st,n)=>st.inventory.find(r=>r.name===n);
 const open=(st,M=createModel)=>M(roots,st).acquire();
 const run=st=>{const h=open(st);return h.decide(h.confirmation);};
 const openRes=st=>res(()=>{open(st);return {status:'opened'};});

 // 1. Digest dump for independent Python recomputation; row bytes for sha256sum.
 { const st=mk(),h=open(st);
   fs.mkdirSync(DUMP,{recursive:true});
   fs.writeFileSync(path.join(DUMP,'bundle.json'),JSON.stringify(h.review.bundle));
   fs.writeFileSync(path.join(DUMP,'bundleDigest.txt'),h.review.bundleDigest);
   for(const r of st.inventory) if(r.type==='regular') fs.writeFileSync(path.join(DUMP,r.name.replace(/\//g,'__')),r.value);
   note('digest',{bundleDigest:h.review.bundleDigest,confirmation:h.confirmation,entries:h.review.bundle.inventory.length,
     reviewKeys:Object.keys(h.review),bundleKeys:Object.keys(h.review.bundle),passwordAbsent:!JSON.stringify(h.review).includes(password),
     decide:res(()=>h.decide(h.confirmation))}); }

 // 2. Thirteen exact slots.
 const limitOf={'source/metadata.json':B.MAX_BYTES,[marker]:4096,'authority/metadata.json':4096,[reg]:4096,[exported]:B.MAX_BYTES,'store/metadata.json':4096,
   [stageName]:E.STAGE_BYTES,[current]:B.MAX_BYTES,[temp]:B.MAX_BYTES,...Object.fromEntries(locks.map(n=>[n,4096]))};
 note('slots',{
  count:rows.length,
  extraRow:openRes(mk(s=>s.inventory.push(file('store/extra.tmp',Buffer.from('x'))))),
  missingRow:openRes(mk(s=>s.inventory.pop())),
  duplicateName:openRes(mk(s=>{s.inventory[1]={...s.inventory[0]};})),
  secondOperationRegistry:openRes(mk(s=>{get(s,reg).name='source/pq18-journal-registry/2.json';})),
  traversalName:openRes(mk(s=>{get(s,'store/metadata.json').name='store/../store/metadata.json';})),
  caseVariant:openRes(mk(s=>{get(s,'store/metadata.json').name='store/Metadata.json';})),
  rowExtraField:openRes(mk(s=>{get(s,current).digest='0'.repeat(64);})),
  rowAccessor:openRes(mk(s=>{const r=get(s,current);const v=r.value;delete r.value;Object.defineProperty(r,'value',{enumerable:true,get:()=>v});})),
  rowNullProto:openRes(mk(s=>{const i=s.inventory.findIndex(r=>r.name===current);s.inventory[i]=Object.assign(Object.create(null),s.inventory[i]);}))});

 // 3. Bounds: each slot at limit+1 and exactly at limit.
 const bounds={};
 for(const [n,lim] of Object.entries(limitOf)){
   bounds[n]={over:openRes(mk(s=>{const r=get(s,n);r.type='regular';r.value=Buffer.alloc(lim+1,32);})),
              atLimit:openRes(mk(s=>{const r=get(s,n);r.type='regular';r.value=Buffer.alloc(lim,32);}))};
 }
 note('bounds',bounds);

 // 4. Types and read errors.
 const types={};
 for(const t of ['symlink','directory','fifo','absent']) types[t]=openRes(mk(s=>{get(s,current).type=t;}));
 types.stringValue=openRes(mk(s=>{get(s,current).value=before.toString('latin1');}));
 types.uint8Value=openRes(mk(s=>{get(s,current).value=new Uint8Array(before);}));
 for(const n of [current,temp,exported,'store/metadata.json',stageName,locks[0]]) for(const code of ['ENOENT','EACCES','EIO',null])
   types[n+'|'+code]=openRes(mk(s=>{const r=get(s,n);r.type='error';r.value=code;}));
 { const st=mk(s=>{const r=get(s,temp);r.type='regular';r.value=Buffer.alloc(0);});const h=open(st);
   types.emptyTemp={entry:h.review.bundle.inventory.find(e=>e.name===temp),tempRelation:h.review.bundle.evidence.tempRelation,label:h.review.bundle.evidence.label}; }
 { const h=open(mk());types.absentTempEntry=h.review.bundle.inventory.find(e=>e.name===temp); }
 note('types_and_errors',types);

 // 5. Strict JSON before context and AAD (count scrypt at refusal).
 let n=0;const orig=crypto.scryptSync;crypto.scryptSync=(...a)=>{n++;return orig(...a);};
 const strict={};
 const scopeCase=(name,f)=>{n=0;const r=openRes(mk(s=>f(s.context)));strict[name]={result:r,scrypt:n};};
 scopeCase('date',c=>{c.scope.binding.x=new Date(0);});
 scopeCase('undefined',c=>{c.scope.binding.x=undefined;});
 scopeCase('negZero',c=>{c.scope.binding.x=-0;});
 scopeCase('nan',c=>{c.scope.binding.x=NaN;});
 scopeCase('sparse',c=>{c.scope.binding.x=[1,,3];});
 scopeCase('arrayExtraProp',c=>{const a=[1];a.foo=1;c.scope.binding.x=a;});
 scopeCase('getter',c=>{Object.defineProperty(c.scope.binding,'x',{enumerable:true,get:()=>1});});
 scopeCase('nonEnumerable',c=>{Object.defineProperty(c.scope.binding,'x',{enumerable:false,value:1});});
 scopeCase('symbolKey',c=>{c.scope.binding[Symbol('x')]=1;});
 scopeCase('nullProto',c=>{c.scope.binding=Object.assign(Object.create(null),c.scope.binding);});
 scopeCase('proxy',c=>{c.scope.binding=new Proxy(c.scope.binding,{});});
 scopeCase('cycle',c=>{c.scope.binding.self=c.scope.binding;});
 scopeCase('loneSurrogateValue',c=>{c.scope.binding.x='\uD800';});
 scopeCase('loneSurrogateKey',c=>{c.scope.binding['\uDC00']=1;});
 scopeCase('depth65',c=>{let o={};const top=o;for(let i=0;i<70;i++){o.a={};o=o.a;}c.scope.binding.x=top;});
 scopeCase('hugeString',c=>{c.scope.binding.x='x'.repeat(B.MAX_BYTES);});
 scopeCase('bigint',c=>{c.scope.binding.x=1n;});
 scopeCase('extraContextKey',c=>{c.note=1;});
 scopeCase('missingPassword',c=>{delete c.password;});
 scopeCase('sharedDag',c=>{const o={v:1};c.scope.binding.x=[o,o];});
 crypto.scryptSync=orig;
 // Metadata strictness.
 const meta=(f)=>openRes(mk(s=>{const r=get(s,'store/metadata.json');r.value=f(r.value);}));
 strict.metaSpaced=meta(v=>Buffer.from(JSON.stringify(JSON.parse(v),null,1)));
 strict.metaFinalNewline=meta(v=>Buffer.concat([v,Buffer.from('\n')]));
 strict.metaTwoNewlines=meta(v=>Buffer.concat([v,Buffer.from('\n\n')]));
 strict.metaCRLF=meta(v=>Buffer.concat([v,Buffer.from('\r\n')]));
 strict.metaBOM=meta(v=>Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),v]));
 strict.metaEscaped=meta(v=>Buffer.from(v.toString().replace('Phil','\\u0050hil')));
 strict.metaDuplicateKey=meta(v=>Buffer.from(v.toString().replace('{','{"schema":"x",')));
 strict.metaInvalidUtf8=meta(v=>Buffer.concat([v.subarray(0,v.length-2),Buffer.from([0xff]),v.subarray(v.length-2)]));
 strict.metaKeyReorder=meta(v=>{const o=JSON.parse(v);return bytes(Object.fromEntries(Object.entries(o).reverse()));});
 strict.metaProtoKey=meta(v=>Buffer.from(v.toString().replace('{','{"__proto__":1,')));
 note('strict_json',strict);

 // 6. Identity and owner checks.
 const idc={};
 const patchJSON=(n,p)=>s=>{const r=get(s,n);r.value=bytes({...JSON.parse(r.value),...p});};
 idc.sessionMismatch=openRes(mk(patchJSON('source/metadata.json',{sessionId:'b'.repeat(64)})));
 idc.markerWrongDir=openRes(mk(patchJSON(marker,{storeDirectory:'/other'})));
 idc.authorityStoreId=openRes(mk(patchJSON('authority/metadata.json',{storeId:'c'.repeat(64)})));
 idc.registrationStoreId=openRes(mk(patchJSON(reg,{storeId:'d'.repeat(64)})));
 idc.registrationDirectory=openRes(mk(patchJSON(reg,{directory:'/source'})));
 idc.storeMetaOp=openRes(mk(patchJSON('store/metadata.json',{operationId:'2'})));
 idc.rootsSame=res(()=>createModel({source:'/a',authority:'/a',store:'/b'},mk()));
 idc.rootsNested=res(()=>createModel({source:'/a/b',authority:'/c',store:'/d'},mk()));
 idc.rootsDotDot=res(()=>createModel({source:'/..',authority:'/c',store:'/d'},mk()));
 idc.opId0=openRes(mk(s=>{s.context.scope.operationId='0';}));
 idc.opId10001=openRes(mk(s=>{s.context.scope.operationId='10001';}));
 idc.ownerPidDiffers=openRes(mk(s=>{get(s,locks[2]).value=owner(locks[2],2,{pid:124});}));
 idc.ownerDuplicateInstance=openRes(mk(s=>{get(s,locks[1]).value=owner(locks[1],0);}));
 idc.ownerSwapped=openRes(mk(s=>{const a=get(s,locks[0]).value;get(s,locks[0]).value=get(s,locks[1]).value;get(s,locks[1]).value=a;}));
 idc.ownerPurpose=openRes(mk(s=>{get(s,locks[0]).value=owner(locks[0],0,{purpose:'recovery'});}));
 idc.ownerExtraField=openRes(mk(s=>{get(s,locks[0]).value=owner(locks[0],0,{x:1});}));
 idc.ownerCreatedAtDiffers=openRes(mk(s=>{get(s,locks[3]).value=owner(locks[3],3,{createdAt:'other'});}));
 idc.ownerUppercaseInstance=openRes(mk(s=>{get(s,locks[0]).value=owner(locks[0],'A');}));
 { const st=mk(),h=open(st);get(st,locks[3]).value=owner(locks[3],3,{createdAt:'2026-12-12T00:00:01Z'});idc.ownerBytesChangeAtDecide=res(()=>h.decide(h.confirmation)); }
 { const st=mk(),h=open(st);get(st,locks[3]).value=Buffer.concat([owner(locks[3],3),Buffer.from('\n')]);idc.ownerNewlineAtDecide=res(()=>h.decide(h.confirmation)); }
 note('identity',idc);

 // 7. Classification and preservation.
 const cls={};
 const withCurSnap=(cur,snap,tmp=null)=>mk(s=>{const c=get(s,current),x=get(s,exported),t=get(s,temp);
   if(cur===null){c.type='error';c.value='ENOENT';}else{c.type='regular';c.value=Buffer.from(cur);}
   if(snap===null){x.type='error';x.value='ENOENT';}else{x.type='regular';x.value=Buffer.from(snap);}
   if(tmp===null){t.type='error';t.value='ENOENT';}else{t.type='regular';t.value=Buffer.from(tmp);}});
 const resealed=E.seal(E.RECORD,E.unseal(E.RECORD,before,context),context);
 for(const [k,[c,x,t]] of Object.entries({parentCurrent:[before,before],parentSnapMissing:[before,null],parentSnapAhead:[before,after],parentSnapResealed:[before,resealed],
   parentSnapGarbage:[before,Buffer.from('{}')],childCurrent:[after,after],childSnapBehind:[after,before],childWithTemp:[after,after,after],parentTempChild:[before,before,after],
   descendant:[third,third],missingCurrent:[null,before],missingBoth:[null,null]})){
   const st=withCurSnap(c,x,t===undefined?null:t);
   try{const h=open(st);cls[k]={classification:h.review.bundle.classification,stageLabel:h.review.bundle.evidence.label,decide:res(()=>h.decide(h.confirmation))};}
   catch(e){cls[k]='threw:'+e.message;}
 }
 note('classification',cls);

 // 8. Holds, wrappers, generations, confirmation, clones, restoration.
 const hold={};
 { const st=mk(),h=open(st);hold.secondWrapper=res(()=>createModel(roots,st).acquire());hold.sameWrapper=res(()=>{h.decide;return createModel(roots,st).acquire();});
   hold.confirmOtherCase=res(()=>h.decide(h.confirmation.toUpperCase()));hold.afterWrongConfirm=res(()=>h.decide(h.confirmation));
   hold.reacquireAfterConsumed=res(()=>{const x=createModel(roots,st).acquire();return x.decide(x.confirmation);}); }
 { const st=mk(),M=createModel(roots,st),a=M.acquire();a.release();const b=M.acquire();a.release();
   hold.staleReleaseDoesNotFreeNew=res(()=>M.acquire());hold.oldConfirmOnNew=res(()=>b.decide(a.confirmation)); }
 { const st=mk(),M=createModel(roots,st),a=M.acquire();a.release();const b=M.acquire();hold.staleHandleDecide=res(()=>a.decide(a.confirmation));hold.newHandleAfterStaleTry=res(()=>b.decide(b.confirmation)); }
 { const st=mk(),h=open(st);hold.twoArgs=res(()=>h.decide(h.confirmation,1)); }
 { const st=mk(),h=open(st);hold.trailingSpace=res(()=>h.decide(h.confirmation+' ')); }
 { const st=mk(),M=createModel(roots,st);hold.failedAcquire=res(()=>{get(st,current).type='symlink';try{M.acquire();}catch{} get(st,current).type='regular';const h=M.acquire();return h.decide(h.confirmation);}); }
 { const st=mk(),h=open(st);const c=structuredClone(st);hold.cloneIndependentHold=res(()=>run(c));hold.originalStillDecides=res(()=>h.decide(h.confirmation)); }
 { const st=mk(),h=open(st);get(st,temp).type='regular';get(st,temp).value=Buffer.from(after);hold.changedTemp=res(()=>h.decide(h.confirmation)); }
 { const st=mk(),h=open(st);get(st,current).value[10]^=1;get(st,current).value[10]^=1;hold.restoredByteMutation=res(()=>h.decide(h.confirmation)); }
 { const st=mk(),h=open(st);const saved=st.inventory;st.inventory=saved.map(r=>({...r}));st.inventory.reverse();hold.reorderedReplacementArray=res(()=>h.decide(h.confirmation)); }
 { const st=mk(),h=open(st);st.context.password='x';hold.passwordChangeAtDecide=res(()=>h.decide(h.confirmation)); }
 { const st=mk(),h=open(st);st.context.storeId='e'.repeat(64);hold.storeIdChangeAtDecide=res(()=>h.decide(h.confirmation)); }
 { const st=mk(),h=open(st);st.context.scope.binding.x=undefined;hold.nonStrictScopeAtDecide=res(()=>h.decide(h.confirmation)); }
 { const st=mk(),h=open(st);get(st,stageName).value=S.build(before,after,context);hold.resealedStageAtDecide=res(()=>h.decide(h.confirmation)); }
 { const st=mk(),h=open(st);h.release();hold.decideAfterOwnRelease=res(()=>h.decide(h.confirmation)); }
 { const st=mk(),h=open(st);const before1=h.review.bundleDigest;h.release();const h2=open(st);hold.sameInputsNewGenerationDigestDiffers=h2.review.bundleDigest!==before1;h2.release(); }
 // Second module instance: fresh require resets generation and WeakMap.
 { const st=mk();const h1=open(st);delete require.cache[BUNDLE_PATH];const M2=require(BUNDLE_PATH).createModel;
   const h2=M2(roots,st).acquire();
   hold.secondModuleInstance={secondAcquiredWhileFirstHeld:true,generations:[h1.review.bundle.generation,h2.review.bundle.generation],
     firstDecide:res(()=>h1.decide(h1.confirmation)),secondDecide:res(()=>h2.decide(h2.confirmation))};
   const st2=mk();const fresh2=M2(roots,st2).acquire();hold.secondModuleInstance.nextGeneration=fresh2.review.bundle.generation;fresh2.release();
   require.cache[BUNDLE_PATH]=undefined;delete require.cache[BUNDLE_PATH]; }
 { // Two fresh instances with identical cloned inputs can mint identical confirmations.
   const load=()=>{delete require.cache[BUNDLE_PATH];return require(BUNDLE_PATH).createModel;};
   const A=load(),Bm=load();const a=A(roots,mk()).acquire(),b=Bm(roots,mk()).acquire();
   hold.crossInstanceSameConfirmation=a.confirmation===b.confirmation;hold.crossInstanceConfirmationAccepted=res(()=>b.decide(a.confirmation));a.release(); }
 note('holds',hold);

 // 9. Buffer own 'length' accessor (row values are trusted in the model; a real adapter would create its own Buffers).
 const acc={};
 { const st=mk();const v=get(st,'store/metadata.json').value;let k=0;Object.defineProperty(v,'length',{get:()=>++k===1?v.byteLength:v.byteLength+8});
   try{const h=open(st);const e=h.review.bundle.inventory.find(x=>x.name==='store/metadata.json');acc.lengthLie={result:'opened',size:e.size,actual:v.byteLength,digestMatchesActual:e.digest===crypto.createHash('sha256').update(Buffer.from(v.buffer,v.byteOffset,v.byteLength)).digest('hex')};}
   catch(e){acc.lengthLie='threw:'+e.message;} }
 { const st=mk();const v=get(st,current).value;Object.defineProperty(v,'length',{get:()=>10});acc.lengthUnder=openRes(st); }
 { const st=mk();const M=createModel(roots,st);const h=M.acquire();const v=get(st,current).value;let inner;
   Object.defineProperty(v,'length',{configurable:true,get(){delete v.length;h.release();try{const h2=M.acquire();inner='reacquired gen '+h2.review.bundle.generation;h2.release();}catch(e){inner='threw';}return v.byteLength;}});
   acc.reentrantReleaseReacquire={outer:res(()=>h.decide(h.confirmation)),inner}; }
 { const st=mk();const M=createModel(roots,st);const h=M.acquire();const v=get(st,current).value;let inner;
   Object.defineProperty(v,'length',{configurable:true,get(){delete v.length;inner=res(()=>h.decide(h.confirmation));return v.byteLength;}});
   acc.reentrantSelfDecide={outer:res(()=>h.decide(h.confirmation)),inner}; }
 note('buffer_accessor',acc);

 // 10. KDF cost per acquire/decide by classification path.
 const kd={};let m=0;crypto.scryptSync=(...a)=>{m++;return orig(...a);};const k=f=>{m=0;f();return m;};
 for(const [name,[c,x,t]] of Object.entries({parentCurrent:[before,before],parentSnapMissing:[before,null],childCurrent:[after,after],parentSnapAhead:[before,after],descendant:[third,third],missingCurrent:[null,before]})){
   const st=withCurSnap(c,x,t===undefined?null:t);let h;kd[name]={acquire:k(()=>{h=open(st);}),decide:k(()=>h.decide(h.confirmation)),
     stageOnly:k(()=>S.snapshotEvidence(get(st,stageName).value,c===null?null:Buffer.from(c),null,context)),classifyOnly:k(()=>C.classify(c===null?null:Buffer.from(c),x===null?null:Buffer.from(x),context))};}
 kd.wrongConfirmation=(()=>{const h=open(mk());return k(()=>h.decide('x'));})();
 kd.strictScopeRefusal=k(()=>openRes(mk(s=>{s.context.scope.binding.x=undefined;})));
 crypto.scryptSync=orig;
 note('kdf',kd);
 fs.writeFileSync(OUT,JSON.stringify(out,null,2));
}finally{fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
