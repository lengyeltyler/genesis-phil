'use strict';
// Claude review 26 independent probe for 846f470. Test-owned fixtures only.
// All fixtures live under ONE isolated parent (TMPDIR is pointed at it before any fixture is made).
// Shared temporary paths are only compared before/after, never searched for cleanup.
// Every entry left in the isolated parent is listed and classified before the parent is removed.
// No live wallets, provider access, signing, execution, export, migration or deployment.
// Usage: node claude26-probe.cjs <out.json>
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {execFileSync,spawnSync}=require('node:child_process');
const SHARED=fs.realpathSync(os.tmpdir());
const sharedNames=()=>fs.readdirSync(SHARED).filter(n=>/^(phil-inventory-|claude26-)/.test(n)).sort();
const sharedBefore=sharedNames();
const ISO=fs.mkdtempSync(path.join(SHARED,'claude26-iso-'));
process.env.TMPDIR=ISO;process.env.TMP=ISO;process.env.TEMP=ISO;
const D=require('./journal-v3-disposable.cjs');
const {createDisposable,disposeDisposable,pinsFor,reserveFixture,stableWriteEpoch,withFixtureWriteSync}=D;
const {observeInventory}=require('./journal-v3-inventory.cjs');
const {acquireFixtureReview}=require('./journal-v3-fixture-review.cjs');
const {createModel}=require('./journal-v3-bundle.cjs');
const {bundleFixture}=require('./journal-v3-bundle-fixtures.cjs');
const OUT=process.argv[2];
const U={openSync:fs.openSync,closeSync:fs.closeSync,renameSync:fs.renameSync,unlinkSync:fs.unlinkSync,rmSync:fs.rmSync};
const big={bigint:true};
const fdCount=()=>fs.readdirSync('/proc/self/fd').length;
const out={};const note=(k,v)=>{out[k]=v;console.log(k,JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x).slice(0,1400));};
const r=fn=>{try{const v=fn();if(v&&v.rows)return 'rows';if(v&&v.status)return v.status+(v.reason?':'+v.reason:'');return v===undefined?'returned':'returned:'+String(v).slice(0,30);}catch(e){return 'threw:'+String(e.code||e.message).slice(0,60);}};
const sleep=ms=>Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,ms);
const ino=p=>{try{return String(fs.lstatSync(p,big).ino);}catch{return null;}};
const listIso=()=>execFileSync('sh',['-c','cd "$1" && find . -mindepth 1 -printf "%y %m %i %s %P\\n" | LC_ALL=C sort -k5','x',ISO]).toString().trim().split('\n').filter(Boolean);

(async()=>{
 const base0=fdCount();
 const work=fs.mkdtempSync(path.join(ISO,'claude26-work-'));
 const fx=await bundleFixture(work);const {roots,rows,context}=fx;
 const populate=h=>{for(const x of rows) if(x.type==='regular') fs.writeFileSync(path.join(h.root,x.name),x.value,{mode:0o600,flag:'wx'});};
 const P=(h,n)=>path.join(h.root,n);
 const log={ok:0,refused:0};
 const fresh=()=>{const h=createDisposable();populate(h);return h;};
 const dispose=h=>{try{disposeDisposable(h);log.ok++;return 'ok';}catch(e){log.refused++;const ln=(new Error().stack.split('\n').slice(2).filter(x=>x.includes('claude26-probe')).map(x=>x).find(x=>!/probe\.cjs:40:/.test(x))||'').match(/:(\d+):\d+\)?$/);const k='line'+(ln?ln[1]:'?');(log.refusedAt=log.refusedAt||{})[k]=(log.refusedAt[k]||0)+1;return 'threw:'+e.message;}};
 const withF=fn=>{const h=fresh();try{return fn(h);}finally{if(pinsFor(h))dispose(h);}};
 const TARGET='store/metadata.json';
 const flip=f=>{const b=fs.readFileSync(f);b[b.length-1]^=1;const fd=U.openSync(f,'r+');fs.writeSync(fd,b,0,b.length,0);U.closeSync(fd);return b;};
 const restoreBytes=(f,b)=>{const fd=U.openSync(f,'r+');fs.writeSync(fd,b,0,b.length,0);U.closeSync(fd);};

 // ---------- A. Timestamp pinning ----------
 const A={delayed:{},sameTick:{},timestampOnly:{},wrapperExit:{},inTreeOwnerRecord:{}};
 const restores={
   nonce:l=>{const b=fs.readFileSync(l);const fd=U.openSync(l,'r+');fs.writeSync(fd,crypto.randomBytes(16),0,16,0);fs.writeSync(fd,b,0,16,0);U.closeSync(fd);},
   link:l=>{fs.linkSync(l,l+'.alias');U.unlinkSync(l+'.alias');},
   chmod:l=>{fs.chmodSync(l,0o644);fs.chmodSync(l,0o600);},
   rename:l=>{U.renameSync(l,l+'.away');U.renameSync(l+'.away',l);},
   truncate:l=>{const b=fs.readFileSync(l);fs.truncateSync(l,0);const fd=U.openSync(l,'r+');fs.writeSync(fd,b,0,16,0);U.closeSync(fd);},
 };
 for(const [k,fn] of Object.entries(restores)){let acc=0,ref=0;for(let i=0;i<20;i++)withF(h=>{sleep(3);fn(h.root+'.lock');r(()=>observeInventory(h,'1'))==='rows'?acc++:ref++;});A.delayed[k]={trials:20,accepted:acc,refused:ref};}
 for(const [k,fn] of Object.entries(restores)){let acc=0,ref=0,ctimeSame=0;for(let i=0;i<100;i++){const h=createDisposable();const l=h.root+'.lock';const s0=fs.lstatSync(l,big);fn(l);const s1=fs.lstatSync(l,big);if(s0.ctimeNs===s1.ctimeNs&&s0.mtimeNs===s1.mtimeNs)ctimeSame++;populate(h);r(()=>observeInventory(h,'1'))==='rows'?acc++:ref++;if(pinsFor(h))dispose(h);}
   A.sameTick[k]={trials:100,accepted:acc,refused:ref,timesUnchangedAfterRestore:ctimeSame};}
 withF(h=>{const l=h.root+'.lock';sleep(3);fs.utimesSync(l,new Date(),new Date());A.timestampOnly.touchNow=r(()=>observeInventory(h,'1'));});
 withF(h=>{const l=h.root+'.lock';const s=fs.lstatSync(l);sleep(3);fs.utimesSync(l,s.atime,s.mtime);A.timestampOnly.restoreOriginalMtime=r(()=>observeInventory(h,'1'));});
 withF(h=>{A.wrapperExit.callbackDeletesLock=r(()=>withFixtureWriteSync(h,()=>{U.unlinkSync(h.root+'.lock');}));A.wrapperExit.afterward=r(()=>observeInventory(h,'1'));});
 withF(h=>{A.wrapperExit.callbackThrowsLockIntact=r(()=>withFixtureWriteSync(h,()=>{throw Error('callback-own-error');}));A.wrapperExit.lockStillValid=r(()=>observeInventory(h,'1'));});
 withF(h=>{A.wrapperExit.callbackThrowsAndDeletesLock=r(()=>withFixtureWriteSync(h,()=>{U.unlinkSync(h.root+'.lock');throw Error('callback-own-error');}));});
 { const h=fresh();sleep(3);A.wrapperExit.restoredInsideCallback=r(()=>withFixtureWriteSync(h,()=>{fs.chmodSync(h.root+'.lock',0o644);fs.chmodSync(h.root+'.lock',0o600);}));dispose(h); }
 // In-tree owner records are evidence, not the harness sibling.
 withF(h=>{const f=P(h,'store/journal.lock');const before=fs.readFileSync(f);flip(f);
   A.inTreeOwnerRecord.siblingStillValid=r(()=>stableWriteEpoch(h));A.inTreeOwnerRecord.observe=r(()=>observeInventory(h,'1'));
   A.inTreeOwnerRecord.rowChanged=!observeInventory(h,'1').rows.find(x=>x.name==='store/journal.lock').value.equals(before);
   const m=createModel(roots,{context:structuredClone(context),inventory:observeInventory(h,'1').rows.map(x=>({...x}))});A.inTreeOwnerRecord.modelAcquire=r(()=>m.acquire());});
 // Creation masks: whole lifecycle in a child with its own private TMPDIR inside ISO.
 A.masks={};
 for(const mask of ['000','022','077','277','377','777']){
   const dir=fs.mkdtempSync(path.join(ISO,'claude26-mask-'+mask+'-'));
   const res=spawnSync(process.execPath,['-e',`process.umask(0o${mask});const fs=require('fs');const d=require(process.argv[1]+'/journal-v3-disposable.cjs');const o={};
     try{const h=d.createDisposable();o.create='ok';o.lockMode=(fs.lstatSync(h.root+'.lock').mode&0o7777).toString(8);o.rootMode=(fs.lstatSync(h.root).mode&0o7777).toString(8);o.storeMode=(fs.lstatSync(h.root+'/store').mode&0o7777).toString(8);
       try{d.disposeDisposable(h);o.dispose='ok';}catch(e){o.dispose='threw:'+e.message;}}catch(e){o.create='threw:'+e.message;}
     console.log(JSON.stringify(o));`,__dirname],{env:{...process.env,TMPDIR:dir},encoding:'utf8'});
   let o;try{o=JSON.parse(res.stdout.trim());}catch{o={raw:res.stdout+res.stderr};}
   o.leftoversInPrivateDir=execFileSync('sh',['-c','cd "$1" && find . -mindepth 1 -printf "%y %m %P\\n" | sed -E "s/phil-inventory-[A-Za-z0-9]+/phil-inventory-*/g; s/retire-[A-Za-z0-9]+/retire-*/g" | LC_ALL=C sort','x',dir]).toString().trim().split('\n').filter(Boolean);
   A.masks[mask]=o;}
 note('timestamps_and_masks',A);

 // ---------- B. Cleanup success and failure ----------
 const B={};
 { const h=fresh();const c0=fdCount();B.success={dispose:dispose(h),fdDelta:fdCount()-c0,rootGone:!fs.existsSync(h.root),lockGone:!fs.existsSync(h.root+'.lock'),retireDirsLeft:fs.readdirSync(ISO).filter(n=>n.includes('.retire-')).length}; }
 const swapCase=(label,targetOf,makeForeign)=>{const h=fresh();const target=targetOf(h);const c0=fdCount();const origIno=ino(target);let foreignIno=null,swapped=false;
   fs.renameSync=function(src,dst){if(src===target&&!swapped){swapped=true;U.renameSync(target,target+'.ours');makeForeign(target);foreignIno=ino(target);}return U.renameSync.call(this,src,dst);};
   let res;try{res=dispose(h);}finally{fs.renameSync=U.renameSync;}
   const retireDirs=fs.readdirSync(ISO).filter(n=>n.startsWith(path.basename(target)+'.retire-'));
   const entry=retireDirs.length?path.join(ISO,retireDirs[0],'entry'):null;
   B[label]={dispose:res,fdDelta:fdCount()-c0,foreignPreservedInRetireDir:!!entry&&ino(entry)===foreignIno,retireDirMode:retireDirs.length?(fs.statSync(path.join(ISO,retireDirs[0])).mode&0o777).toString(8):null,
     ourOriginalAtOursPathSameInode:ino(target+'.ours')===origIno,originalPathNow:fs.existsSync(target)?'exists':'absent',otherTargetRemoved:label.startsWith('root')?!fs.existsSync(h.root+'.lock'):!fs.existsSync(h.root)};};
 swapCase('rootSwapBeforeRename',h=>h.root,t=>{fs.mkdirSync(t,{mode:0o700});fs.writeFileSync(path.join(t,'foreign'),'F');});
 swapCase('lockSwapBeforeRename',h=>h.root+'.lock',t=>{fs.writeFileSync(t,crypto.randomBytes(16),{flag:'wx',mode:0o600});});
 const failCase=(label,fnName,match)=>{const h=fresh();const c0=fdCount();const lockIno=ino(h.root+'.lock'),rootIno=ino(h.root);let n=0;const orig=fs[fnName];
   fs[fnName]=function(p,...a){if(match(p)&&++n===1)throw Object.assign(Error('EIO injected'),{code:'EIO'});return orig.call(this,p,...a);};
   let res;try{res=dispose(h);}finally{fs[fnName]=orig;}
   const ent=n=>fs.readdirSync(ISO).filter(x=>x.startsWith(n+'.retire-')).map(d=>path.join(ISO,d,'entry'));
   B[label]={dispose:res,fdDelta:fdCount()-c0,lockRetireEntryInodes:ent(path.basename(h.root+'.lock')).map(ino),lockInode:lockIno,rootRetireEntryInodes:ent(path.basename(h.root)).map(ino),rootInode:rootIno,
     lockAtOriginalPath:fs.existsSync(h.root+'.lock'),rootAtOriginalPath:fs.existsSync(h.root),handleRevoked:r(()=>disposeDisposable(h))};};
 failCase('lockUnlinkFailure','unlinkSync',p=>p.includes('.lock.retire-'));
 failCase('rootRemoveFailure','rmSync',p=>p.includes('.retire-')&&!p.includes('.lock.retire-'));
 failCase('lockRenameFailure','renameSync',p=>p.endsWith('.lock'));
 note('cleanup',B);

 // ---------- C. Bridge, guarded model and unguarded comparison ----------
 const C={};
 const review=h=>acquireFixtureReview(h,roots,context);
 withF(h=>{const s=review(h);C.happy={keys:Object.keys(s),decide:s.decide(s.confirmation),release:s.release(),releaseTwice:s.release(),decideAfterRelease:r(()=>s.decide(s.confirmation))};});
 // Low-level verifier failure at each phase (synthetic model only).
 C.phases={};
 for(const phase of ['acquire','acquired','decide','decided','release']){const rowsNow=withF(h=>observeInventory(h,'1').rows);
   const m=createModel(roots,{context:structuredClone(context),inventory:rowsNow},p=>p!==phase);
   let x={};try{const s=m.acquire();x.acquire='ok';x.decide=s.decide(s.confirmation);x.release=s.release();}catch(e){x.acquire='threw:'+e.message;}C.phases[phase]=x;}
 // Bridge drift scenarios.
 const drift=(label,beforeDecide,beforeRelease)=>withF(h=>{const s=review(h);const t=P(h,TARGET);const orig=fs.readFileSync(t);
   beforeDecide&&beforeDecide(h,t,orig);const d=s.decide(s.confirmation);beforeRelease&&beforeRelease(h,t,orig);const rel=s.release();
   C[label]={decide:d.status+(d.reason?':'+d.reason:'')+(d.label?':'+d.label:''),release:rel.status+(rel.reason?':'+rel.reason:'')};});
 drift('directDriftBeforeDecide',(h,t)=>flip(t));
 drift('directDriftAfterDecide',null,(h,t)=>flip(t));
 drift('directDriftRestoredBeforeDecide',(h,t,o)=>{flip(t);restoreBytes(t,o);});
 drift('epochIdenticalWriteBeforeDecide',(h,t,o)=>withFixtureWriteSync(h,()=>restoreBytes(t,o)));
 drift('siblingReplacedSameBytesBeforeDecide',h=>{const l=h.root+'.lock',b=fs.readFileSync(l);U.unlinkSync(l);fs.writeFileSync(l,b,{flag:'wx',mode:0o600});});
 drift('inodeSwapSameBytesBeforeDecide',(h,t,o)=>{U.unlinkSync(t);fs.writeFileSync(t,o,{flag:'wx',mode:0o600});});
 withF(h=>{const g=fresh();try{const s=review(h);const t=P(h,TARGET);C.wrongHandleWrite=r(()=>withFixtureWriteSync(g,()=>{flip(t);}));
   C.wrongHandleWriteIntoReviewedTree={decide:r(()=>s.decide(s.confirmation)),release:r(()=>s.release()),otherEpoch:String(stableWriteEpoch(g))};}finally{dispose(g);}});
 // Drift during the post-capture ('acquired') reread: inject on the 2nd observation's first open.
 withF(h=>{let obs=0,done=false;const t=P(h,TARGET);
   fs.openSync=function(f,...a){if(f===h.root&&!done){obs++;if(obs===2){done=true;flip(t);}}return U.openSync.call(this,f,...a);};
   try{C.driftDuringAcquiredReread=r(()=>review(h));}finally{fs.openSync=U.openSync;}
   C.reacquireAfterFailedAcquisition=r(()=>{const s=review(h);s.release();return {status:'reacquired'};});});
 withF(h=>{const bad={...context,scope:{...context.scope,operationId:'2'}};C.failedAcquisitionBadContext=r(()=>acquireFixtureReview(h,roots,bad));C.reservationEndedAfterFailure=r(()=>{const s=review(h);s.release();return {status:'reacquired'};});});
 withF(h=>{const s=review(h);C.duplicateAcquire=r(()=>review(h));C.disposeWhileReserved=r(()=>disposeDisposable(h));C.handleStillUsable=r(()=>stableWriteEpoch(h));s.release();});
 withF(h=>{const s1=review(h);s1.release();const s2=review(h);C.reacquisitionNewConfirmation=s1.confirmation!==s2.confirmation;C.oldConfirmationOnNewSession=r(()=>s2.decide(s1.confirmation));s2.release();});
 // Never-released review pins the fixture.
 { const h=fresh();const s=review(h);s.decide(s.confirmation);C.neverReleased={disposeRefused:r(()=>disposeDisposable(h)),stillOnDisk:fs.existsSync(h.root)};s.release();C.neverReleased.disposeAfterRelease=dispose(h); }
 // Aliasing: does the returned review share mutable bytes with the bridge's private snapshot?
 withF(h=>{const s=review(h);const t=P(h,TARGET);const entry=(s.review.bundle.inventory||[]).find(e=>e&&(e.name===TARGET||e[0]===TARGET));
   const val=entry&&(entry.value||entry.bytes||entry[1]);C.aliasing={entryFound:!!entry,valueIsBuffer:Buffer.isBuffer(val),inventoryFrozen:Object.isFrozen(s.review.bundle.inventory)};
   if(Buffer.isBuffer(val)){const nb=flip(t);try{nb.copy(val);C.aliasing.mutatedReviewCopy=true;}catch(e){C.aliasing.mutatedReviewCopy='threw:'+e.message;}C.aliasing.decideAfterDriftAndMutation=r(()=>s.decide(s.confirmation));}
   C.aliasing.release=r(()=>s.release());});
 // Child exits while a review is reserved.
 { const dir=fs.mkdtempSync(path.join(ISO,'claude26-child-'));
   const res=spawnSync(process.execPath,['-e',`const d=require(process.argv[1]+'/journal-v3-disposable.cjs');const fx=require(process.argv[1]+'/journal-v3-bundle-fixtures.cjs');const {acquireFixtureReview}=require(process.argv[1]+'/journal-v3-fixture-review.cjs');const fs=require('fs'),path=require('path');
     (async()=>{const w=fs.mkdtempSync(path.join(process.env.TMPDIR,'w-'));const f=await fx.bundleFixture(w);const h=d.createDisposable();for(const x of f.rows)if(x.type==='regular')fs.writeFileSync(path.join(h.root,x.name),x.value,{mode:0o600,flag:'wx'});
     const s=acquireFixtureReview(h,f.roots,f.context);console.log(JSON.stringify({root:h.root,nonce:fs.readFileSync(h.root+'.lock').toString('hex'),decided:s.decide(s.confirmation).status}));process.exit(9);})();`,__dirname],{env:{...process.env,TMPDIR:dir},encoding:'utf8',timeout:60000});
   let info={};try{info=JSON.parse(res.stdout.trim());}catch{info={raw:(res.stdout+res.stderr).slice(0,300)};}
   C.childExitDuringReview={status:res.status,decided:info.decided,left:fs.readdirSync(dir).map(n=>n.replace(/phil-inventory-[A-Za-z0-9]+/,'phil-inventory-*').replace(/^w-[A-Za-z0-9]+/,'w-*')).sort(),
     staleLockMatchesChildNonce:info.root?fs.readFileSync(info.root+'.lock').toString('hex')===info.nonce:null,exclusiveOnStale:info.root?r(()=>fs.openSync(info.root+'.lock','wx+',0o600)):null,childPidGone:(()=>{try{execFileSync('ps',['-p',String(res.pid),'-o','pid=']);return false;}catch{return true;}})()}; }
 // Unguarded model: no link to the files at all.
 withF(h=>{const m=createModel(roots,{context:structuredClone(context),inventory:observeInventory(h,'1').rows});const s=m.acquire();flip(P(h,TARGET));
   C.unguardedAfterFileDrift={decide:r(()=>s.decide(s.confirmation)),releaseReturns:r(()=>s.release())};});
 // Separation and authority.
 withF(h=>{const s=review(h);const lockHex=fs.readFileSync(h.root+'.lock').toString('hex');const json=JSON.stringify(s.review,(_,x)=>typeof x==='bigint'?String(x):Buffer.isBuffer(x)?x.toString('hex'):x);
   const d=s.decide(s.confirmation);
   C.separation={lockNonceInReview:json.includes(lockHex),lockNonceInConfirmation:s.confirmation.includes(lockHex),writeEpochInReview:/writeEpoch/.test(json),lockInodeInReview:json.includes('"'+ino(h.root+'.lock')+'"'),
     confirmationShape:s.confirmation.replace(/[0-9a-f]{16,}/g,'<hex>'),sessionKeys:Object.keys(s),decisionKeys:Object.keys(d),decisionStatus:d.status,
     functionsInDecision:Object.values(d).some(v=>typeof v==='function'),release:s.release().status};});
 note('bridge',C);

 // ---------- Accounting ----------
 out.disposeLog=log;out.fdDeltaOverall=fdCount()-base0;
 const entries=listIso();
 const classify=l=>{const p=l.split(' ').slice(4).join(' ');
   if(p.startsWith('claude26-work-'))return 'probe bundle-fixture work dir';
   if(p.startsWith('claude26-mask-'))return 'child umask private dir';
   if(p.startsWith('claude26-child-'))return 'child exit private dir';
   if(/\.retire-[^/]+(\/|$)/.test(p))return 'retirement dir from injected failure/swap';
   if(/\.(ours|alias|away)$/.test(p)||/\.ours\//.test(p))return 'original moved aside by simulated swap';
   if(/^phil-inventory-[^/]+\.lock$/.test(p))return 'sibling lock';
   if(/^phil-inventory-[^/]+(\/|$)/.test(p))return 'fixture tree';
   return 'UNCLASSIFIED';};
 const top=entries.filter(l=>!l.split(' ').slice(4).join(' ').includes('/'));
 const tally={};for(const l of top){const c=classify(l);tally[c]=(tally[c]||0)+1;}
 out.isoTopLevelAccounting=tally;out.isoTopLevelEntries=top.map(l=>l.split(' ')[0]+' '+l.split(' ')[1]+' '+l.split(' ').slice(4).join(' ').replace(/phil-inventory-[A-Za-z0-9]+/g,'phil-inventory-*').replace(/retire-[A-Za-z0-9]+/g,'retire-*').replace(/claude26-(work|mask-...|child)-[A-Za-z0-9]+/g,'claude26-$1-*'));
 out.isoTotalEntries=entries.length;
 note('accounting',{tally,unclassified:top.filter(l=>classify(l)==='UNCLASSIFIED').length,total:entries.length,fdDelta:out.fdDeltaOverall,dispose:log});
 execFileSync('chmod',['-R','u+rwX',ISO]);U.rmSync(ISO,{recursive:true});
 out.sharedBefore=sharedBefore.length;out.sharedAfter=sharedNames().length;out.isoRemoved=!fs.existsSync(ISO);
 console.log('shared',out.sharedBefore,'->',out.sharedAfter,'isoRemoved',out.isoRemoved);
 if(OUT)fs.writeFileSync(OUT,JSON.stringify(out,(_,x)=>typeof x==='bigint'?String(x):Buffer.isBuffer(x)?x.toString('hex'):x,2)+'\n');
})().catch(e=>{console.error('PROBE ERROR',e);process.exitCode=1;out.error=String(e&&e.stack);try{if(OUT)fs.writeFileSync(OUT+'.partial',JSON.stringify(out,(_,x)=>typeof x==='bigint'?String(x):Buffer.isBuffer(x)?x.toString('hex'):x,2)+'\n');}catch{}console.error('ISO left for inspection:',ISO);});
