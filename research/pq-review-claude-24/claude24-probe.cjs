'use strict';
// Claude review 24 independent probe for 2789592 (cooperative writes during disposable scans).
// Disposable mkdtemp fixtures only; every fixture is disposed in finally. No real paths, locks,
// recovery, signing, broadcast, migration or export. Linux /proc/self/fd is used for positions.
// Usage: node claude24-probe.cjs <out.json> [full|strace]
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync,spawn}=require('node:child_process');
const {createDisposable,disposeDisposable,pinsFor,stableGeneration,withFixtureWriteSync}=require('./journal-v3-disposable.cjs');
const {observeInventory}=require('./journal-v3-inventory.cjs');
const {createModel}=require('./journal-v3-bundle.cjs');
const {bundleFixture}=require('./journal-v3-bundle-fixtures.cjs');
const OUT=process.argv[2], MODE=process.argv[3]||'full';
const TMP=fs.realpathSync(os.tmpdir());
// Unhooked references, captured before any hook is installed. Probe I/O uses only these.
const U={openSync:fs.openSync,closeSync:fs.closeSync,opendirSync:fs.opendirSync,rmSync:fs.rmSync};
const readRaw=f=>{const fd=U.openSync(f,'r');try{const n=fs.fstatSync(fd).size,b=Buffer.alloc(n);let o=0;while(o<n)o+=fs.readSync(fd,b,o,n-o,o);return b;}finally{U.closeSync(fd);}};
const writeRaw=(f,b)=>{const fd=U.openSync(f,'r+');try{fs.writeSync(fd,b,0,b.length,0);}finally{U.closeSync(fd);}};
const fdLinks=()=>fs.readdirSync('/proc/self/fd').map(n=>{try{return fs.readlinkSync('/proc/self/fd/'+n);}catch{return null;}}).filter(Boolean);
const fdCount=()=>fdLinks().length;
const under=(root)=>fdLinks().filter(l=>l===root||l.startsWith(root+'/')).length;
const marker=label=>{try{fs.statSync('/claude24-marker-'+label);}catch{}};
const out={};const note=(k,v)=>{out[k]=v;console.log(k,JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x).slice(0,1600));};
const r=fn=>{try{const v=fn();return v&&v.rows?'rows':(v===undefined?'returned':'returned:'+String(v));}catch(e){return 'threw:'+String(e.message).slice(0,60);}};
const tree=root=>execFileSync('sh',['-c','cd "$1" && find . -printf "%y %p %i %s %m %T@\\n" | LC_ALL=C sort && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum; true','x',root]).toString();

(async()=>{
 const work=fs.mkdtempSync(path.join(TMP,'claude24-'));const mine=[];const base0=fdCount();
 const left=()=>fs.readdirSync(TMP).filter(n=>n.startsWith('phil-inventory-')).length;const left0=left();
 try{
 const fx=await bundleFixture(work);const {roots,rows,context}=fx;
 const populate=h=>{for(const x of rows) if(x.type==='regular') fs.writeFileSync(path.join(h.root,x.name),x.value,{mode:0o600});};
 const P=(h,n)=>path.join(h.root,n);
 const disposeLog=[];
 const withFixture=fn=>{const h=createDisposable();populate(h);try{return fn(h);}finally{try{disposeDisposable(h);disposeLog.push('ok');}catch(e){disposeLog.push('refused:'+e.message);}}};
 const TARGET='store/metadata.json';

 // Hooks: count only the reader's opens/closes while a scan is active. Probe I/O uses U.*.
 let scan=null;
 const hookOpen=function(f,...a){
   if(scan){ if(scan.outstanding===0&&!scan.started){scan.started=true;scan.fire('start');}
     if(f===scan.target){scan.targetOpens++;scan.fire(scan.targetOpens===1?'beforeBoth':scan.targetOpens===2?'betweenReads':'extraOpen');} }
   const fd=U.openSync.call(fs,f,...a);
   if(scan){scan.outstanding++;scan.fdPath.set(fd,f);}
   return fd;};
 const hookClose=function(fd){
   const p=scan&&scan.fdPath.get(fd);U.closeSync.call(fs,fd);
   if(scan&&p!==undefined){scan.fdPath.delete(fd);scan.outstanding--;
     if(p===scan.target&&scan.targetOpens===2)scan.fire('afterSecond');
     if(scan.outstanding===0)scan.fire('finalClose');}};
 const observe=(h,target,at,inject)=>{
   const evidence={};
   scan={target,targetOpens:0,outstanding:0,started:false,fdPath:new Map(),done:false,
     fire(pos){if(this.done||pos!==at)return;this.done=true;
       marker(pos);
       evidence.fdsAtTarget=fdLinks().filter(l=>l===target).length;evidence.fdsUnderRoot=under(h.root);
       evidence.readerTargetOpens=this.targetOpens;evidence.pre=readRaw(target);
       const before=fs.lstatSync(target,{bigint:true});inject();const after=fs.lstatSync(target,{bigint:true});
       evidence.post=readRaw(target);evidence.ctimeChanged=before.ctimeNs!==after.ctimeNs||before.mtimeNs!==after.mtimeNs;}};
   fs.openSync=hookOpen;fs.closeSync=hookClose;
   let res=null,err=null;
   try{res=observeInventory(h,'1');}catch(e){err=e.message;}finally{fs.openSync=U.openSync;fs.closeSync=U.closeSync;scan=null;}
   evidence.injected='pre' in evidence;
   if(res){const v=res.rows.find(x=>x.name===path.relative(h.root,target)).value;evidence.returned=evidence.injected?(v.equals(evidence.post)?'post':v.equals(evidence.pre)?'pre':'other'):'n/a';}
   return {res,err,evidence};};
 const flipped=(b,k)=>{const c=Buffer.from(b);c[c.length-1-(k%8)]^=1;return c;};

 if(MODE==='strace'){
   // One direct trial per position; markers appear in strace as stat("/claude24-marker-<pos>").
   const seen={};
   for(const pos of ['start','beforeBoth','betweenReads','afterSecond','finalClose']) withFixture(h=>{
     const t=P(h,TARGET);console.log('TRIAL',pos,t);
     const o=observe(h,t,pos,()=>writeRaw(t,flipped(readRaw(t),1)));
     seen[pos]={accepted:!o.err,returned:o.evidence.returned,fdsUnderRoot:o.evidence.fdsUnderRoot,readerTargetOpens:o.evidence.readerTargetOpens,target:t};});
   note('strace_trials',seen);return;
 }

 // ---------- A. Generation lifecycle ----------
 const A={};
 withFixture(h=>{
   const g=()=>{try{return String(stableGeneration(h));}catch(e){return 'threw:'+e.message;}};
   const t=P(h,TARGET),orig=readRaw(t);
   A.initial=g();
   withFixtureWriteSync(h,()=>writeRaw(t,flipped(orig,0)));A.afterChangingWrite=g();
   withFixtureWriteSync(h,()=>writeRaw(t,readRaw(t)));A.afterIdenticalBytes=g();
   A.observeAfterCompletedWrites=r(()=>observeInventory(h,'1'));
   A.failingWrite=r(()=>withFixtureWriteSync(h,()=>{writeRaw(t,orig);throw Error('fixture failure');}));A.afterFailingWrite=g();
   A.returnsValue=r(()=>withFixtureWriteSync(h,()=>0));A.afterReturnsValue=g();
   A.notFunction=r(()=>withFixtureWriteSync(h,42));A.afterNotFunction=g();
   const nested={};
   withFixtureWriteSync(h,()=>{nested.generationInside=g();nested.observe=r(()=>observeInventory(h,'1'));
     nested.nestedWrite=r(()=>withFixtureWriteSync(h,()=>{nested.innerRan=true;}));nested.innerRan=!!nested.innerRan;
     nested.dispose=r(()=>disposeDisposable(h));nested.fdsUnderRootAfterRefusedDispose=under(h.root);
     const other=createDisposable();try{withFixtureWriteSync(other,()=>{});nested.otherHandleGeneration=String(stableGeneration(other));}finally{disposeDisposable(other);}});
   A.nested=nested;A.afterNested=g();A.observeAfterNested=r(()=>observeInventory(h,'1'));
   A.resultOwnKeys=Reflect.ownKeys(observeInventory(h,'1')).map(String);
   A.resultJson=r(()=>JSON.stringify(observeInventory(h,'1')));
 });
 // Async and deferred callbacks: wrapper semantics only (outside the documented guarantee).
 await (async()=>{const h=createDisposable();populate(h);const t=P(h,TARGET),orig=readRaw(t);
   try{ A.asyncCallback=r(()=>withFixtureWriteSync(h,async()=>{await null;writeRaw(t,flipped(orig,2));}));
     A.afterAsync=String(stableGeneration(h));
     A.deferredCallback=r(()=>withFixtureWriteSync(h,()=>{setImmediate(()=>writeRaw(t,flipped(orig,3)));}));
     await new Promise(res=>setImmediate(res));await new Promise(res=>setImmediate(res));
     A.deferredWriteLandedAfterReturn=!readRaw(t).equals(orig);A.observeAfterDeferred=r(()=>observeInventory(h,'1'));A.afterDeferred=String(stableGeneration(h));
   } finally{disposeDisposable(h);disposeLog.push('ok');}})();
 { const h=createDisposable();const pins=pinsFor(h);disposeDisposable(h);disposeLog.push('ok');
   A.afterDispose={stableGeneration:r(()=>stableGeneration(h)),write:r(()=>withFixtureWriteSync(h,()=>{A.callbackRanAfterDispose=true;})),observe:r(()=>observeInventory(h,'1')),held:r(()=>pins[0].held())};
   A.callbackRanAfterDispose=!!A.callbackRanAfterDispose; }
 note('generation',A);

 // ---------- B. Real ext4 timing: direct vs wrapped, no metadata masking ----------
 const positions=['start','beforeBoth','betweenReads','afterSecond','finalClose'];
 const timing={};
 for(const pos of positions) for(const wrapped of [false,true]){
   const N=40;const s={trials:N,injected:0,accepted:0,refused:0,returned:{},ctimeChanged:0,fdsAtTarget:new Set(),fdsUnderRoot:new Set(),readerTargetOpens:new Set(),errors:new Set()};
   for(let i=0;i<N;i++) withFixture(h=>{
     const t=P(h,TARGET);
     const o=observe(h,t,pos,()=>{const w=()=>writeRaw(t,flipped(readRaw(t),i));wrapped?withFixtureWriteSync(h,w):w();});
     const e=o.evidence;if(e.injected){s.injected++;s.fdsAtTarget.add(e.fdsAtTarget);s.fdsUnderRoot.add(e.fdsUnderRoot);s.readerTargetOpens.add(e.readerTargetOpens);if(e.ctimeChanged)s.ctimeChanged++;}
     if(o.err){s.refused++;s.errors.add(o.err);}else{s.accepted++;s.returned[e.returned]=(s.returned[e.returned]||0)+1;}
     s.generationAfter=String(stableGeneration(h));});
   for(const k of ['fdsAtTarget','fdsUnderRoot','readerTargetOpens','errors'])s[k]=[...s[k]];
   timing[pos+(wrapped?'/wrapped':'/direct')]=s;
 }
 note('timing_ext4',timing);

 // ---------- C. Another process writing the same fixture (outside the guarantee) ----------
 const C={};
 await (async()=>{const h=createDisposable();populate(h);const t=P(h,TARGET),orig=readRaw(t);
   const child=spawn(process.execPath,['-e',`const fs=require('fs');const t=process.argv[1];const b=fs.readFileSync(t);let i=0;const fd=fs.openSync(t,'r+');setInterval(()=>{},1000);(function loop(){for(let k=0;k<200;k++){b[b.length-1]^=1;fs.writeSync(fd,b,0,b.length,0);}setImmediate(loop);})();`,t],{stdio:'ignore'});
   try{
     await new Promise(res=>setTimeout(res,200));
     C.childVisible=execFileSync('ps',['-p',String(child.pid),'-o','pid=,comm=']).toString().trim().length>0;
     let acc=0,ref=0,diff=0;
     for(let i=0;i<40;i++){try{const v=observeInventory(h,'1').rows.find(x=>x.name===TARGET).value;acc++;if(!v.equals(orig))diff++;}catch{ref++;}await new Promise(res=>setImmediate(res));}
     C.trials=40;C.accepted=acc;C.refused=ref;C.acceptedWithChildBytes=diff;C.generationAfter=String(stableGeneration(h));
   } finally{
     child.kill('SIGKILL');await new Promise(res=>child.once('exit',res));
     C.childGone=(()=>{try{execFileSync('ps',['-p',String(child.pid),'-o','pid=']);return false;}catch{return true;}})();
     disposeDisposable(h);disposeLog.push('ok');}})();
 note('other_process',C);

 // ---------- D. Disposal, missing root, revocation, descriptor cleanup ----------
 const Dd={};
 { const h=createDisposable();populate(h);const pins=pinsFor(h),moved=h.root+'-claude24-moved';
   fs.renameSync(h.root,moved);mine.push(moved);const t0=tree(moved);const c0=fdCount();
   try{disposeDisposable(h);Dd.missingRoot='returned';}catch(e){Dd.missingRoot=e.message;Dd.missingRootMentionsPath=String(e.message).includes(h.root)||String(e.stack).includes(h.root);}
   Dd.missingRootFdDelta=fdCount()-c0;Dd.missingRootHeld=pins.map(p=>r(()=>p.held()));
   Dd.missingRootWrite=r(()=>withFixtureWriteSync(h,()=>{}));Dd.missingRootObserve=r(()=>observeInventory(h,'1'));
   Dd.movedTreeUntouched=tree(moved)===t0; }
 { const h=createDisposable();populate(h);const copy=h.root+'-claude24-copy';fs.cpSync(h.root,copy,{recursive:true});mine.push(copy);
   fs.rmSync(h.root,{recursive:true});fs.cpSync(copy,h.root,{recursive:true});mine.push(h.root);const t0=tree(h.root);const c0=fdCount();
   Dd.replacedRootObserve=r(()=>observeInventory(h,'1'));Dd.replacedRootDispose=r(()=>disposeDisposable(h));Dd.replacedRootFdDelta=fdCount()-c0;
   Dd.replacementPreserved=fs.existsSync(h.root)&&tree(h.root)===t0; }
 { const h=createDisposable();populate(h);const moved=h.root+'-claude24-moved2';fs.renameSync(h.root,moved);mine.push(moved);
   const target=fs.mkdtempSync(path.join(TMP,'claude24-target-'));mine.push(target);fs.writeFileSync(path.join(target,'keep'),'k');fs.symlinkSync(target,h.root);mine.push(h.root);
   const t0=tree(target);Dd.symlinkRootDispose=r(()=>disposeDisposable(h));Dd.symlinkTargetUnchanged=tree(target)===t0; }
 { const h=createDisposable();populate(h);const c0=fdCount();const saved=fs.rmSync;let n=0;
   fs.rmSync=function(...a){if(++n===1)throw Object.assign(Error('EIO injected'),{code:'EIO'});return saved.apply(this,a);};
   try{Dd.rmFailure=r(()=>disposeDisposable(h));}finally{fs.rmSync=saved;}
   Dd.rmFailureFdDelta=fdCount()-c0;Dd.rmFailureTreeLeft=fs.existsSync(h.root);Dd.rmFailureHandleRevoked=r(()=>disposeDisposable(h));
   if(fs.existsSync(h.root))mine.push(h.root); }
 { Dd.forged=r(()=>disposeDisposable(Object.freeze({root:fs.mkdtempSync(path.join(TMP,'claude24-forged-'))})));mine.push(...fs.readdirSync(TMP).filter(n=>n.startsWith('claude24-forged-')).map(n=>path.join(TMP,n))); }
 { const h=createDisposable();populate(h);Dd.disposeOnce=r(()=>disposeDisposable(h));Dd.disposeTwice=r(()=>disposeDisposable(h)); }
 note('disposal',Dd);

 // ---------- E. Special bits: actual filesystem coverage on this platform ----------
 const E={files:{},directories:{}};
 for(const bits of [0o4000,0o2000,0o1000,0o6000,0o7000]) withFixture(h=>{const f=P(h,'source/pq18-plan-authority.json');
   let set;try{fs.chmodSync(f,bits|0o600);set=(fs.statSync(f).mode&0o7777).toString(8);}catch(e){set='chmod:'+e.code;}
   E.files[bits.toString(8)]={actualMode:set,read:r(()=>observeInventory(h,'1'))};
   fs.chmodSync(f,0o600);});
 for(const bits of [0o2000,0o1000]) withFixture(h=>{const d=P(h,'store');
   fs.chmodSync(d,bits|0o700);E.directories['store '+bits.toString(8)]={actualMode:(fs.statSync(d).mode&0o7777).toString(8),read:r(()=>observeInventory(h,'1'))};fs.chmodSync(d,0o700);});
 note('special_bits',E);

 // ---------- F. Separation: rows and identities only; counter outside the model ----------
 const F=withFixture(h=>{const t=P(h,TARGET);const a=observeInventory(h,'1');
   withFixtureWriteSync(h,()=>writeRaw(t,readRaw(t)));withFixtureWriteSync(h,()=>{});const b=observeInventory(h,'1');
   const model=res=>{const m=createModel(roots,{context:structuredClone(context),inventory:res.rows.map(x=>({...x}))}).acquire();return {status:m.decide(m.confirmation).status,confirmationShape:String(m.confirmation).replace(/[0-9a-f]{16,}/g,'<hex>')};};
   return {generationAfterTwoWrites:String(stableGeneration(h)),rowsEqualAcrossGenerations:JSON.stringify(a.rows.map(x=>[x.name,x.type,Buffer.isBuffer(x.value)?x.value.toString('hex'):x.value]))===JSON.stringify(b.rows.map(x=>[x.name,x.type,Buffer.isBuffer(x.value)?x.value.toString('hex'):x.value])),
     identitiesEqual:JSON.stringify(a.identities)===JSON.stringify(b.identities),modelA:model(a),modelB:model(b),
     generationInRows:a.rows.some(x=>'generation' in x),generationInIdentities:a.identities.some(x=>'generation' in x)};});
 note('separation',F);

 out.disposeLog={ok:disposeLog.filter(x=>x==='ok').length,other:disposeLog.filter(x=>x!=='ok')};
 out.fdDeltaOverall=fdCount()-base0;out.phiLeftoverDeltaBeforeCleanup=left()-left0;
 } finally {
   for(const p of mine){try{const s=fs.lstatSync(p);if(s.isSymbolicLink())fs.unlinkSync(p);else{execFileSync('chmod',['-R','u+rwX',p]);U.rmSync(p,{recursive:true,force:true});}}catch{}}
   U.rmSync(work,{recursive:true,force:true});
   out.leftoverAfterCleanup=fs.readdirSync(TMP).filter(n=>n.startsWith('phil-inventory-')||n.startsWith('claude24-')).length;
   console.log('disposeLog',JSON.stringify(out.disposeLog),'fdDeltaOverall',out.fdDeltaOverall,'leftovers',out.phiLeftoverDeltaBeforeCleanup,'->',out.leftoverAfterCleanup);
   if(OUT)fs.writeFileSync(OUT,JSON.stringify(out,(_,x)=>typeof x==='bigint'?String(x):Buffer.isBuffer(x)?x.toString('hex'):x,2)+'\n');
 }
})().catch(e=>{console.error('PROBE ERROR',e);process.exitCode=1;});
