'use strict';
// Claude review 25 independent probe for d7fe9ca (sibling locks in disposable fixtures).
// Throwaway mkdtemp fixtures only; every fixture is disposed in finally. Every tree and sibling the
// probe creates is recorded in a ledger with its identity; only ledger entries that still match their
// recorded identity are removed by the probe. No live paths, runtime locks, recovery, signing,
// broadcast, migration, execution or export. Linux /proc/self/fd is used for descriptor positions.
// Usage: node claude25-probe.cjs <out.json> [full|strace]
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {execFileSync,spawnSync}=require('node:child_process');
const DISP=require.resolve('./journal-v3-disposable.cjs');
const {createDisposable,disposeDisposable,pinsFor,stableWriteEpoch,withFixtureWriteSync}=require(DISP);
const {observeInventory}=require('./journal-v3-inventory.cjs');
const {createModel}=require('./journal-v3-bundle.cjs');
const {bundleFixture}=require('./journal-v3-bundle-fixtures.cjs');
const OUT=process.argv[2],MODE=process.argv[3]||'full';
const TMP=fs.realpathSync(os.tmpdir());
const U={openSync:fs.openSync,closeSync:fs.closeSync,rmSync:fs.rmSync,unlinkSync:fs.unlinkSync,mkdtempSync:fs.mkdtempSync};
const big={bigint:true};
const fdLinks=()=>fs.readdirSync('/proc/self/fd').map(n=>{try{return fs.readlinkSync('/proc/self/fd/'+n);}catch{return null;}}).filter(Boolean);
const fdCount=()=>fdLinks().length;
const under=root=>fdLinks().filter(l=>l===root||l.startsWith(root+'/')).length;
const lockFds=root=>fdLinks().filter(l=>l===root+'.lock'||l===root+'.lock (deleted)').length;
const marker=label=>{try{fs.statSync('/claude25-marker-'+label);}catch{}};
const out={};const note=(k,v)=>{out[k]=v;console.log(k,JSON.stringify(v,(_,x)=>typeof x==='bigint'?String(x):x).slice(0,1500));};
const r=fn=>{try{const v=fn();return v&&v.rows?'rows':(v===undefined?'returned':'returned:'+String(v).slice(0,40));}catch(e){return 'threw:'+String(e.code||e.message).slice(0,60);}};
const tree=root=>execFileSync('sh',['-c','cd "$1" && find . -printf "%y %p %i %s %m\\n" | LC_ALL=C sort && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum; true','x',root]).toString();
const sid=s=>({dev:String(s.dev),ino:String(s.ino),birth:String(s.birthtimeNs),ctime:String(s.ctimeNs),mode:(Number(s.mode)&0o7777).toString(8),nlink:String(s.nlink),size:String(s.size)});
const tmpNames=()=>fs.readdirSync(TMP).filter(n=>n.startsWith('phil-inventory-')||n.startsWith('claude25-')).sort();

// ---------- Ledger of everything this probe creates ----------
const ledger=[];
const record=(kind,p,extra={})=>{let id=null;try{const s=fs.lstatSync(p,big);id={dev:String(s.dev),ino:String(s.ino)};}catch{}const e={kind,path:p,id,...extra,fate:'open'};ledger.push(e);return e;};
// Remove an entry only if the path still matches the identity (and bytes, for lock files) recorded for it.
const ownedRemove=e=>{
  let s;try{s=fs.lstatSync(e.path,big);}catch{e.fate=e.fate==='open'?'absent':e.fate;return;}
  if(!e.id||String(s.dev)!==e.id.dev||String(s.ino)!==e.id.ino){e.fate='identity-mismatch:not-removed';return;}
  if(e.bytes&&!(s.isFile()&&fs.readFileSync(e.path).toString('hex')===e.bytes)){e.fate='bytes-mismatch:not-removed';return;}
  if(s.isDirectory()){execFileSync('chmod',['-R','u+rwX',e.path]);U.rmSync(e.path,{recursive:true});}else U.unlinkSync(e.path);
  e.fate='removed-by-probe-after-verification';};

(async()=>{
 const before=tmpNames();const base0=fdCount();
 const work=U.mkdtempSync(path.join(TMP,'claude25-'));const workE=record('work-dir',work);
 const disposeLog=[];
 try{
 const fx=await bundleFixture(work);const {roots,rows,context}=fx;
 const populate=h=>{for(const x of rows) if(x.type==='regular') fs.writeFileSync(path.join(h.root,x.name),x.value,{mode:0o600,flag:'wx'});};
 const P=(h,n)=>path.join(h.root,n);
 const fresh=()=>{const h=createDisposable();const t=record('tree',h.root);const l=record('lock',h.root+'.lock',{bytes:fs.readFileSync(h.root+'.lock').toString('hex')});populate(h);return {h,t,l};};
 const dispose=(f)=>{try{disposeDisposable(f.h);disposeLog.push('ok');f.t.fate=fs.existsSync(f.t.path)?'left-after-dispose':'removed-by-dispose';f.l.fate=fs.existsSync(f.l.path)?'left-after-dispose':'removed-by-dispose';return 'ok';}
   catch(e){disposeLog.push('refused');f.t.fate='left-after-refused-dispose';f.l.fate=fs.existsSync(f.l.path)?'left-after-refused-dispose':'absent-after-refused-dispose';return 'threw:'+e.message;}};
 const withF=fn=>{const f=fresh();try{return fn(f);}finally{if(pinsFor(f.h))dispose(f);}};
 const TARGET='store/metadata.json';

 // Hooks: count the reader's opens/closes during one observation. Probe I/O never goes through hooks.
 let scan=null;
 const hookOpen=function(f,...a){
   if(scan){if(!scan.started){scan.started=true;scan.fire('start');}
     if(f===scan.target){scan.targetOpens++;if(scan.targetOpens===2)scan.fire('betweenReads');}}
   const fd=U.openSync.call(fs,f,...a);if(scan){scan.outstanding++;scan.fdPath.set(fd,f);}return fd;};
 const hookClose=function(fd){const p=scan&&scan.fdPath.get(fd);U.closeSync.call(fs,fd);
   if(scan&&p!==undefined){scan.fdPath.delete(fd);scan.outstanding--;if(scan.outstanding===0)scan.fire('finalClose');}};
 const observe=(h,at,inject)=>{
   const ev={};
   scan={target:P(h,TARGET),targetOpens:0,outstanding:0,started:false,fdPath:new Map(),done:false,
     fire(pos){if(this.done||pos!==at)return;this.done=true;marker(pos);
       ev.scanFdsUnderRoot=under(h.root);ev.lockFds=lockFds(h.root);ev.readerTargetOpens=this.targetOpens;
       inject();}};
   fs.openSync=hookOpen;fs.closeSync=hookClose;let res=null,err=null;
   try{res=observeInventory(h,'1');}catch(e){err=e.message;}finally{fs.openSync=U.openSync;fs.closeSync=U.closeSync;scan=null;}
   ev.injected='lockFds' in ev;return {res,err,ev};};

 if(MODE==='strace'){ // One clean observation, markers around it, for syscall ordering.
   withF(f=>{console.log('LOCK',f.h.root+'.lock');console.log('ROOT',f.h.root);marker('observe-begin');observeInventory(f.h,'1');marker('observe-end');});
   return;}

 // ---------- A. Creation: placement, mode, bytes, descriptor identity, privacy ----------
 const A={};
 { const c0=fdCount();const f=fresh();const h=f.h,lock=h.root+'.lock';
   A.fdDeltaAfterCreate=fdCount()-c0;A.lockFdsOpen=lockFds(h.root);
   A.placement={siblingOfRoot:path.dirname(lock)===path.dirname(h.root),dirIsRealTmp:path.dirname(lock)===TMP,name:path.basename(lock)===path.basename(h.root)+'.lock',insideRoot:lock.startsWith(h.root+'/')};
   const ls=fs.lstatSync(lock,big);A.lockStat=sid(ls);A.isFile=ls.isFile();A.uidMatches=Number(ls.uid)===process.getuid();
   const bytes=fs.readFileSync(lock);A.lockLength=bytes.length;
   const other=fresh();A.noncesDiffer=!bytes.equals(fs.readFileSync(other.h.root+'.lock'));dispose(other);
   // Held descriptor: find the /proc fd pointing at the lock and compare its fstat with the path.
   const fdn=fs.readdirSync('/proc/self/fd').find(n=>{try{return fs.readlinkSync('/proc/self/fd/'+n)===lock;}catch{return false;}});
   const held=fs.fstatSync(Number(fdn),big);A.heldMatchesPath=String(held.dev)===String(ls.dev)&&String(held.ino)===String(ls.ino)&&String(held.birthtimeNs)===String(ls.birthtimeNs);
   A.heldFdFlags=fs.readFileSync('/proc/self/fdinfo/'+fdn,'utf8').split('\n').find(l=>l.startsWith('flags')).split(/\s+/)[1];
   A.handleKeys=Object.keys(h);A.pinKeys=Object.keys(pinsFor(h)[0]);
   A.nonceInHandleOrPins=JSON.stringify([h,pinsFor(h)],(_,x)=>typeof x==='bigint'?String(x):x).includes(bytes.toString('hex'));
   A.rootTreeHasNoSibling=!tree(h.root).includes(path.basename(h.root)+'.lock');A.layoutLockSlots=(require('./journal-v3-layout.cjs').locks||[]).slice();
   A.observeClean=r(()=>observeInventory(h,'1'));A.writeEpoch=String(stableWriteEpoch(h));
   const c1=fdCount();A.dispose=dispose(f);A.fdDeltaAfterDispose=fdCount()-c1;A.lockGone=!fs.existsSync(lock);A.rootGone=!fs.existsSync(h.root); }
 // Foreign lock appears between mkdtemp and exclusive creation: must be refused and preserved.
 { let foreign=null,foreignE=null;const c0=fdCount();
   fs.mkdtempSync=function(...a){const p=U.mkdtempSync.apply(this,a);if(String(a[0]).includes('phil-inventory-')&&!foreign){foreign=p+'.lock';fs.writeFileSync(foreign,'FOREIGN-LOCK-BYTES',{flag:'wx',mode:0o600});foreignE=record('foreign-lock',foreign,{bytes:Buffer.from('FOREIGN-LOCK-BYTES').toString('hex')});record('tree-of-failed-create',p);}return p;};
   try{A.foreignLockAtCreate=r(()=>createDisposable());}finally{fs.mkdtempSync=U.mkdtempSync;}
   A.foreignLockPreserved=fs.readFileSync(foreign,'utf8')==='FOREIGN-LOCK-BYTES';A.failedCreateRootRemoved=!fs.existsSync(foreign.slice(0,-5));A.failedCreateFdDelta=fdCount()-c0;
   ownedRemove(foreignE);ledger.filter(e=>e.kind==='tree-of-failed-create').forEach(e=>{e.fate=fs.existsSync(e.path)?'left':'removed-by-createDisposable';}); }
 // umask variants in a child (its own private TMPDIR): exact mode 0600 is required.
 A.umask={};
 for(const mask of ['022','077','277','000']){
   const dir=U.mkdtempSync(path.join(TMP,'claude25-umask-'));const de=record('umask-dir',dir);
   const res=spawnSync(process.execPath,['-e',`process.umask(0o${mask});const d=require(process.argv[1]);try{const h=d.createDisposable();const m=(require('fs').lstatSync(h.root+'.lock').mode&0o7777).toString(8);d.disposeDisposable(h);console.log('ok',m);}catch(e){console.log('threw',e.message);}`,DISP],{env:{...process.env,TMPDIR:dir},encoding:'utf8'});
   A.umask[mask]={result:res.stdout.trim(),leftovers:fs.readdirSync(dir)};ownedRemove(de);}
 note('creation',A);

 // ---------- B. Lock changes during a scan: observed loss versus restored between samples ----------
 const kinds={
   deleted:(l)=>fs.unlinkSync(l),
   renamedAway:(l)=>fs.renameSync(l,l+'.away'),
   replacedSameNonce:(l,nonce)=>{fs.unlinkSync(l);fs.writeFileSync(l,nonce,{flag:'wx',mode:0o600});},
   reacquiredNewNonce:(l)=>{fs.unlinkSync(l);fs.writeFileSync(l,crypto.randomBytes(16),{flag:'wx',mode:0o600});},
   nonceChangedInPlace:(l)=>{const fd=U.openSync(l,'r+');fs.writeSync(fd,crypto.randomBytes(16),0,16,0);U.closeSync(fd);},
   extraLink:(l)=>fs.linkSync(l,l+'.alias'),
   mode0644:(l)=>fs.chmodSync(l,0o644),
   mode0400:(l)=>fs.chmodSync(l,0o400),
   truncated:(l)=>fs.truncateSync(l,0),
   appendedByte:(l)=>fs.appendFileSync(l,'x'),
   timesOnly:(l)=>fs.utimesSync(l,new Date(0),new Date(0)),
 };
 const restoredKinds={
   nonceChangedThenRestored:(l,nonce)=>{const fd=U.openSync(l,'r+');fs.writeSync(fd,crypto.randomBytes(16),0,16,0);fs.writeSync(fd,nonce,0,16,0);U.closeSync(fd);},
   linkThenUnlink:(l)=>{fs.linkSync(l,l+'.alias');fs.unlinkSync(l+'.alias');},
   chmodThenRestore:(l)=>{fs.chmodSync(l,0o644);fs.chmodSync(l,0o600);},
   renameAwayAndBack:(l)=>{fs.renameSync(l,l+'.away');fs.renameSync(l+'.away',l);},
   truncateThenRestore:(l,nonce)=>{fs.truncateSync(l,0);const fd=U.openSync(l,'r+');fs.writeSync(fd,nonce,0,16,0);U.closeSync(fd);},
 };
 const B={observedLoss:{},restoredBetweenSamples:{}};
 const lossCase=(name,fn,pos)=>{const f=fresh();const h=f.h,lock=h.root+'.lock',nonce=fs.readFileSync(lock);const t0=tree(h.root);const c0=fdCount();
   const st0=fs.lstatSync(lock,big);let st1=null;
   const o=observe(h,pos,()=>{fn(lock,nonce);});
   try{st1=fs.lstatSync(lock,big);}catch{}
   const res={position:pos,scanFdsAtInjection:o.ev.scanFdsUnderRoot,readerTargetOpens:o.ev.readerTargetOpens,observe:o.err?('threw:'+o.err):'rows',
     ctimeChanged:st1?String(st1.ctimeNs)!==String(st0.ctimeNs):'path-absent',
     laterObserve:r(()=>observeInventory(h,'1')),laterWrite:r(()=>withFixtureWriteSync(h,()=>{res.callbackRan=true;})),
     dispose:null,pinsAfter:null,treePreserved:null,lockPathAfter:null};
   res.dispose=dispose(f);res.pinsAfter=String(pinsFor(h));res.fdDeltaAfterDispose=fdCount()-c0;
   res.treePreserved=fs.existsSync(h.root)?tree(h.root)===t0:'removed';
   try{const b=fs.readFileSync(lock);res.lockPathAfter=b.equals(nonce)?'original-nonce':b.length===16?'other-16-bytes':'len-'+b.length;}catch{res.lockPathAfter='absent';}
   // Test-owned cleanup: every artifact this case created, verified against the ledger identity or known bytes.
   for(const extra of [lock+'.away',lock+'.alias'])if(fs.existsSync(extra)){const e=record('case-artifact',extra);e.id=f.l.id;ownedRemove(e);if(e.fate!=='removed-by-probe-after-verification'){const s=fs.lstatSync(extra,big);e.note='inode '+s.ino;}}
   if(fs.existsSync(lock)&&f.l.fate!=='removed-by-dispose'){ // A replacement written by this case has a new inode; verify by bytes we wrote, else by original identity.
     const s=fs.lstatSync(lock,big);if(String(s.ino)!==f.l.id.ino){const e=record('case-replacement-lock',lock);ownedRemove(e);f.l.fate='replaced-in-case';}else{f.l.bytes=fs.readFileSync(lock).toString('hex');f.l.note='bytes changed by this case; identity verified by dev/ino';ownedRemove(f.l);}}
   if(fs.existsSync(h.root)&&f.t.fate!=='removed-by-dispose')ownedRemove(f.t);
   return res;};
 for(const [k,fn] of Object.entries(kinds)) for(const pos of ['betweenReads','finalClose']) B.observedLoss[k+'@'+pos]=lossCase(k,fn,pos);
 for(const [k,fn] of Object.entries(restoredKinds)){
   const N=40;let accepted=0,refused=0,ctimeChanged=0;
   for(let i=0;i<N;i++){const x=lossCase(k,fn,i%2?'finalClose':'betweenReads');if(x.observe==='rows')accepted++;else refused++;if(x.ctimeChanged===true)ctimeChanged++;}
   B.restoredBetweenSamples[k]={trials:N,accepted,refused,lockCtimeChangedSinceAcquire:ctimeChanged};}
 // Same-tick restoration immediately after acquisition: how often would ctime still differ?
 { let n=0,changed=0;for(let i=0;i<200;i++){const f=fresh();const l=f.h.root+'.lock';const s0=fs.lstatSync(l,big);fs.chmodSync(l,0o644);fs.chmodSync(l,0o600);const s1=fs.lstatSync(l,big);n++;if(s1.ctimeNs!==s0.ctimeNs)changed++;dispose(f);}
   B.immediateRestoreCtimeChanged={trials:n,changed}; }
 note('lock_changes',B);

 // ---------- C. Other processes: contention, reads, path writes, exited and killed holders ----------
 const C={};
 withF(f=>{const h=f.h,lock=h.root+'.lock';const nonce=fs.readFileSync(lock);
   C.childExclusive=execFileSync(process.execPath,['-e',"try{require('fs').openSync(process.argv[1],'wx+',0o600);console.log('opened')}catch(e){console.log(e.code)}",lock],{encoding:'utf8'}).trim();
   C.childReadOnly=execFileSync(process.execPath,['-e',"const b=require('fs').readFileSync(process.argv[1]);console.log(b.length)",lock],{encoding:'utf8'}).trim();
   C.afterChildRead=r(()=>observeInventory(h,'1'));
   C.lockUnchanged=fs.readFileSync(lock).equals(nonce); });
 // A child that writes other bytes into the lock through its path while the parent holds it.
 { const f=fresh();const lock=f.h.root+'.lock';
   execFileSync(process.execPath,['-e',"const fs=require('fs');const fd=fs.openSync(process.argv[1],'r+');fs.writeSync(fd,Buffer.alloc(16,7),0,16,0);",lock]);
   C.afterChildPathWrite=r(()=>observeInventory(f.h,'1'));C.disposeAfterChildPathWrite=dispose(f);
   C.lockLeftWithChildBytes=fs.existsSync(lock)&&fs.readFileSync(lock).equals(Buffer.alloc(16,7));
   const e=record('child-written-lock',lock,{bytes:Buffer.alloc(16,7).toString('hex')});e.id=f.l.id;ownedRemove(e);f.l.fate='child-overwrote-then-'+e.fate;ownedRemove(f.t); }
 // Exited and killed holders in a private TMPDIR. The child reports its root and nonce; cleanup verifies both.
 for(const how of ['exit','SIGKILL']){
   const dir=U.mkdtempSync(path.join(TMP,'claude25-holder-'));const de=record('holder-dir',dir);
   const res=spawnSync(process.execPath,['-e',`const d=require(process.argv[1]);const h=d.createDisposable();const fs=require('fs');console.log(JSON.stringify({root:h.root,nonce:fs.readFileSync(h.root+'.lock').toString('hex')}));${how==='exit'?'process.exit(23)':"process.kill(process.pid,'SIGKILL')"}`,DISP],{env:{...process.env,TMPDIR:dir},encoding:'utf8'});
   const info=JSON.parse(res.stdout.trim());const names=fs.readdirSync(dir).sort();
   const pidGone=(()=>{try{execFileSync('ps',['-p',String(res.pid),'-o','pid=']);return false;}catch{return true;}})();
   const lock=info.root+'.lock';
   const x={status:res.status,signal:res.signal,childGone:pidGone,leftNames:names.map(n=>n.replace(/phil-inventory-[A-Za-z0-9]+/,'phil-inventory-*')),
     lockBytesMatchReportedNonce:fs.readFileSync(lock).toString('hex')===info.nonce,exclusiveOnStale:r(()=>fs.openSync(lock,'wx+',0o600))};
   // Independent ownership verification before cleanup: the private dir is ours, the child-reported root lies inside it, and the lock bytes match the reported nonce.
   x.verifiedOwnership=path.dirname(info.root)===dir&&x.lockBytesMatchReportedNonce;
   if(x.verifiedOwnership){const le=record('stale-lock',lock,{bytes:info.nonce});ownedRemove(le);const te=record('stale-tree',info.root);ownedRemove(te);x.cleanup=[le.fate,te.fate];}
   ownedRemove(de);C['holder_'+how]=x;}
 note('processes',C);

 // ---------- D. Cleanup failures, release and removal races, descriptor closure ----------
 const D={};
 { const f=fresh();const c0=fdCount();let n=0;
   fs.rmSync=function(...a){if(++n===1)throw Object.assign(Error('EIO injected'),{code:'EIO'});return U.rmSync.apply(this,a);};
   try{D.rmFailure=dispose(f);}finally{fs.rmSync=U.rmSync;}
   D.rmFailureFdDelta=fdCount()-c0;D.rmFailureTreeLeft=fs.existsSync(f.h.root);D.rmFailureLockReleased=!fs.existsSync(f.h.root+'.lock');D.rmFailureHandle=r(()=>disposeDisposable(f.h));
   f.l.fate=D.rmFailureLockReleased?'removed-by-dispose':f.l.fate;ownedRemove(f.t); }
 { const f=fresh();const c0=fdCount();let n=0;
   fs.unlinkSync=function(...a){if(++n===1)throw Object.assign(Error('EIO injected'),{code:'EIO'});return U.unlinkSync.apply(this,a);};
   try{D.unlinkFailure=dispose(f);}finally{fs.unlinkSync=U.unlinkSync;}
   D.unlinkFailureFdDelta=fdCount()-c0;D.unlinkFailureTreeRemoved=!fs.existsSync(f.h.root);D.unlinkFailureLockLeft=fs.existsSync(f.h.root+'.lock');
   f.t.fate=D.unlinkFailureTreeRemoved?'removed-by-dispose':f.t.fate;ownedRemove(f.l); }
 // Release race (simulated interleaving): a foreign file takes the lock path between the final check and unlink.
 { const f=fresh();const lock=f.h.root+'.lock';let swapped=false;
   fs.unlinkSync=function(p,...a){if(p===lock&&!swapped){swapped=true;fs.renameSync(lock,lock+'.ours');fs.writeFileSync(lock,'FOREIGN',{flag:'wx',mode:0o600});}return U.unlinkSync.call(this,p,...a);};
   try{D.releaseRace=dispose(f);}finally{fs.unlinkSync=U.unlinkSync;}
   D.releaseRaceForeignUnlinked=!fs.existsSync(lock);D.releaseRaceOursStillAt=fs.existsSync(lock+'.ours')?'lock.ours':'absent';
   const e=record('our-lock-moved-by-race',lock+'.ours',{bytes:f.l.bytes});e.id=f.l.id;ownedRemove(e);f.l.fate='moved-by-simulated-race-then-'+e.fate; }
 // Removal race (simulated interleaving): a foreign directory takes the root path between the root check and rmSync.
 { const f=fresh();const root=f.h.root;let swapped=false;
   fs.rmSync=function(p,...a){if(p===root&&!swapped){swapped=true;fs.renameSync(root,root+'.ours');fs.mkdirSync(root,{mode:0o700});fs.writeFileSync(path.join(root,'foreign'),'F');}return U.rmSync.call(this,p,...a);};
   try{D.removalRace=dispose(f);}finally{fs.rmSync=U.rmSync;}
   D.removalRaceForeignDirRemoved=!fs.existsSync(root);D.removalRaceOursStillAt=fs.existsSync(root+'.ours')?'root.ours':'absent';
   const e=record('our-tree-moved-by-race',root+'.ours');e.id=f.t.id;ownedRemove(e);f.t.fate='moved-by-simulated-race-then-'+e.fate; }
 note('cleanup_races',D);

 // ---------- E. Writes: direct, deferred, wrong handle, lock-deleting callback ----------
 const E={};
 withF(f=>{const t=P(f.h,TARGET),orig=fs.readFileSync(t);const ch=Buffer.from(orig);ch[0]^=1;
   const d=observe(f.h,'finalClose',()=>{const fd=U.openSync(t,'r+');fs.writeSync(fd,ch,0,ch.length,0);U.closeSync(fd);});
   E.directAtFinalClose={observe:d.err?'threw:'+d.err:'rows',returnedStale:d.res?d.res.rows.find(x=>x.name===TARGET).value.equals(orig):null}; });
 withF(f=>{const t=P(f.h,TARGET),orig=fs.readFileSync(t);const ch=Buffer.from(orig);ch[0]^=1;
   const d=observe(f.h,'finalClose',()=>withFixtureWriteSync(f.h,()=>{const fd=U.openSync(t,'r+');fs.writeSync(fd,ch,0,ch.length,0);U.closeSync(fd);}));
   E.wrappedAtFinalClose=d.err?'threw:'+d.err:'rows'; });
 await (async()=>{const f=fresh();try{const t=P(f.h,TARGET),orig=fs.readFileSync(t);const ch=Buffer.from(orig);ch[0]^=1;let p;
   withFixtureWriteSync(f.h,()=>{p=Promise.resolve().then(()=>fs.writeFileSync(t,ch));});
   E.deferredBeforeTick=observeInventory(f.h,'1').rows.find(x=>x.name===TARGET).value.equals(orig)?'old-bytes':'new-bytes';await p;
   E.deferredAfterTick=observeInventory(f.h,'1').rows.find(x=>x.name===TARGET).value.equals(ch)?'new-bytes-accepted':'other';}finally{dispose(f);}})();
 withF(f=>{const g=fresh();try{const t=P(f.h,TARGET),orig=fs.readFileSync(t);const ch=Buffer.from(orig);ch[0]^=1;
   const d=observe(f.h,'finalClose',()=>withFixtureWriteSync(g.h,()=>{const fd=U.openSync(t,'r+');fs.writeSync(fd,ch,0,ch.length,0);U.closeSync(fd);}));
   E.wrongHandleAtFinalClose={observe:d.err?'threw:'+d.err:'rows',returnedStale:d.res?d.res.rows.find(x=>x.name===TARGET).value.equals(orig):null,otherEpoch:String(stableWriteEpoch(g.h))};}finally{dispose(g);}});
 { const f=fresh();E.callbackDeletesLock=r(()=>withFixtureWriteSync(f.h,()=>{fs.unlinkSync(f.h.root+'.lock');}));
   E.observeAfterLockDeletingCallback=r(()=>observeInventory(f.h,'1'));E.disposeAfter=dispose(f);f.l.fate='deleted-by-callback';ownedRemove(f.t); }
 note('writes',E);

 // ---------- F. Separation ----------
 const F=withF(f=>{const h=f.h,nonceHex=fs.readFileSync(h.root+'.lock').toString('hex');const a=observeInventory(h,'1');
   withFixtureWriteSync(h,()=>{});const b=observeInventory(h,'1');
   const m=createModel(roots,{context:structuredClone(context),inventory:a.rows.map(x=>({...x}))}).acquire();
   const json=JSON.stringify(a,(_,x)=>typeof x==='bigint'?String(x):x);
   return {resultKeys:Reflect.ownKeys(a).map(String),rowKeys:Object.keys(a.rows[0]),identityKeys:Object.keys(a.identities[0]),
     nonceInResult:json.includes(nonceHex)||JSON.stringify(a.rows.map(x=>Buffer.isBuffer(x.value)?x.value.toString('hex'):x.value)).includes(nonceHex),
     nonceInConfirmation:String(m.confirmation).includes(nonceHex),lockInRowNames:a.rows.some(x=>x.name.includes('lock')),
     rowsEqualAcrossEpochs:JSON.stringify(a.rows.map(x=>[x.name,Buffer.isBuffer(x.value)?x.value.toString('hex'):x.value]))===JSON.stringify(b.rows.map(x=>[x.name,Buffer.isBuffer(x.value)?x.value.toString('hex'):x.value])),
     writeEpoch:String(stableWriteEpoch(h)),decide:m.decide(m.confirmation).status,confirmationShape:String(m.confirmation).replace(/[0-9a-f]{16,}/g,'<hex>')};});
 note('separation',F);
 } finally {
   for(const e of ledger.filter(e=>e.kind==='tree'||e.kind==='lock'))if(e.fate==='open'&&fs.existsSync(e.path))e.fate='unexpected-open';
   ownedRemove(workE);
   const after=tmpNames();
   out.disposeLog={ok:disposeLog.filter(x=>x==='ok').length,refused:disposeLog.filter(x=>x!=='ok').length};
   out.fdDeltaOverall=fdCount()-base0;
   const fates={};for(const e of ledger){const k=e.kind+' -> '+e.fate;fates[k]=(fates[k]||0)+1;}
   out.ledger={entries:ledger.length,fates,all:ledger.map(e=>({kind:e.kind,name:path.basename(e.path),id:e.id,fate:e.fate,note:e.note})),stillPresent:ledger.filter(e=>fs.existsSync(e.path)).map(e=>e.kind+':'+e.fate)};
   out.tmpNamesBefore=before.length;out.tmpNamesAfter=after.length;out.newTmpNamesNotInLedger=after.filter(n=>!before.includes(n));
   console.log('ledger',JSON.stringify(out.ledger),'disposeLog',JSON.stringify(out.disposeLog),'fdDelta',out.fdDeltaOverall,'tmp',out.tmpNamesBefore,'->',out.tmpNamesAfter);
   if(OUT)fs.writeFileSync(OUT,JSON.stringify(out,(_,x)=>typeof x==='bigint'?String(x):x,2)+'\n');
 }
})().catch(e=>{console.error('PROBE ERROR',e);process.exitCode=1;});
