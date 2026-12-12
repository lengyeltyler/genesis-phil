'use strict';
// Claude review 23 independent probe for 2cfa88f. Disposable mkdtemp fixtures only; every fixture is disposed in finally.
// No real paths, locks, recovery, signing, broadcast or export. Linux /proc/self/fd is used for descriptor accounting.
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const DISP=require.resolve('./journal-v3-disposable.cjs');
const {createDisposable,disposeDisposable,pinsFor}=require(DISP);
const {observeInventory}=require('./journal-v3-inventory.cjs');
const {createModel}=require('./journal-v3-bundle.cjs');
const {bundleFixture}=require('./journal-v3-bundle-fixtures.cjs');
const OUT=process.argv[2];
const out={};const note=(k,v)=>{out[k]=v;console.log(k,JSON.stringify(v).slice(0,1400));};
const TMP=fs.realpathSync(os.tmpdir());
const fdList=()=>fs.readdirSync('/proc/self/fd').map(Number).filter(n=>{try{fs.fstatSync(n);return true;}catch{return false;}});
const fdCount=()=>fdList().length;
const leftovers=()=>fs.readdirSync(TMP).filter(n=>n.startsWith('phil-inventory-')).length;
const stableTree=root=>execFileSync('sh',['-c','cd "$1" && find . -printf "%y %p %i %s %m %U %T@\\n" 2>&1 | LC_ALL=C sort && find . -type f -print0 2>/dev/null | LC_ALL=C sort -z | xargs -0 -r sha256sum 2>&1; true','x',root]).toString();
const findTree=root=>execFileSync('sh',['-c','cd "$1" && find . -printf "%y %p %i %n %s %m %U %T@ %C@\\n" 2>&1 | LC_ALL=C sort && find . -type f -print0 2>/dev/null | LC_ALL=C sort -z | xargs -0 -r sha256sum 2>&1; true','x',root]).toString();
const r=fn=>{try{const v=fn();return v&&v.rows?'rows':(v===undefined?'returned':'returned:'+typeof v);}catch(e){return 'threw:'+String(e.message).slice(0,50);}};
let capturedPins=null;
(async()=>{const work=fs.mkdtempSync(path.join(TMP,'claude23-'));const myReplacements=[];try{
 const fx=await bundleFixture(work);const {roots,rows,context}=fx;
 const populate=h=>{for(const x of rows) if(x.type==='regular') fs.writeFileSync(path.join(h.root,x.name),x.value,{mode:0o600});};
 const P=(h,n)=>path.join(h.root,n);
 // Every fixture is disposed in finally; failures of disposal are recorded, then any leftover is cleaned by the probe.
 const disposeLog=[];
 const withFixture=(fn)=>{const h=createDisposable();populate(h);try{return fn(h);}finally{try{disposeDisposable(h);disposeLog.push('ok');}catch(e){disposeLog.push('refused:'+e.message);}}};
 const base0=fdCount(),left0=leftovers();

 // ---------- A. Creation descriptors, birth time, scan descriptors ----------
 const desc={};
 { const before=fdList();const h=createDisposable();populate(h);
   try{
     const after=fdList();const added=after.filter(n=>!before.includes(n));
     desc.createAdds=added.length;
     desc.addedPointTo=added.map(n=>path.relative(h.root,fs.readlinkSync('/proc/self/fd/'+n))||'.').sort();
     const pins=pinsFor(h);
     desc.birthtimes=pins.map(p=>({name:p.name||'(root)',birthtimeNs:String(p.birthtimeNs),nonzero:p.birthtimeNs>0n}));
     desc.birthtimeMatchesStatx=pins.every(p=>p.birthtimeNs===fs.lstatSync(p.directory,{bigint:true}).birthtimeNs);
     const c0=fdCount();desc.cleanRead=r(()=>observeInventory(h,'1'));desc.fdAfterCleanRead=fdCount()-c0;
     fs.writeFileSync(P(h,'store/extra'),'x',{mode:0o600});const c1=fdCount();desc.refusedRead=r(()=>observeInventory(h,'1'));desc.fdAfterRefusal=fdCount()-c1;fs.unlinkSync(P(h,'store/extra'));
     // Failure mid-scan: throw from readSync on the third file read.
     const savedRead=fs.readSync;let n=0;fs.readSync=function(...a){if(++n===3)throw new Error('injected');return savedRead.apply(this,a);};
     const c2=fdCount();desc.injectedReadError=r(()=>observeInventory(h,'1'));fs.readSync=savedRead;desc.fdAfterInjectedError=fdCount()-c2;
     // Scan descriptors are separate from creation descriptors: count distinct fds open during a read.
     const savedOpen=fs.openSync;const opened=[];fs.openSync=function(...a){const fd=savedOpen.apply(this,a);opened.push(fd);return fd;};
     observeInventory(h,'1');fs.openSync=savedOpen;
     desc.scanFdsDistinctFromCreation=opened.every(fd=>!added.includes(fd));
   } finally { capturedPins=pinsFor(h); disposeDisposable(h); }
   desc.fdAfterDispose=fdCount()-before.length;desc.rootGone=!fs.existsSync(h.root);
   desc.pinsForAfterDispose=r(()=>String(pinsFor(h)));desc.capturedHeldAfterDispose=r(()=>capturedPins.map(p=>p.held()));desc.observeAfterDispose=r(()=>observeInventory(h,'1'));desc.disposeTwice=r(()=>disposeDisposable(h)); }
 { // createDisposable failure: throw on the 4th directory open.
   const savedOpen=fs.openSync;let k=0;const b=fdCount(),l=leftovers();
   fs.openSync=function(...a){if(++k===4)throw new Error('injected');return savedOpen.apply(this,a);};
   desc.createFailure=r(()=>createDisposable());fs.openSync=savedOpen;
   desc.createFailureFdDelta=fdCount()-b;desc.createFailureLeftoverDelta=leftovers()-l; }
 note('descriptors',desc);

 // ---------- B. Delete-first recreation, permissions, unpinned reuse ----------
 const rec={};
 for(const ns of ['authority','source','store','source/pq18-journal-registry','source/pq18-journal-snapshots']){
   rec[ns]=withFixture(h=>{const pin=pinsFor(h).find(p=>p.name===ns);const save=fs.mkdtempSync(path.join(TMP,'claude23-save-'));
     try{fs.cpSync(P(h,ns),path.join(save,'x'),{recursive:true});fs.rmSync(P(h,ns),{recursive:true});fs.cpSync(path.join(save,'x'),P(h,ns),{recursive:true});
       const s=fs.lstatSync(P(h,ns),{bigint:true});
       return {inoReused:s.ino===pin.held().ino,birthDiffers:s.birthtimeNs!==pin.birthtimeNs,result:r(()=>observeInventory(h,'1'))};}
     finally{fs.rmSync(save,{recursive:true,force:true});}});
 }
 { // Unpinned reuse sample (no creation descriptor): repeat the parent measurement.
   const d=fs.mkdtempSync(path.join(TMP,'claude23-reuse-'));let dirReuse=0,fileReuse=0;
   try{for(let i=0;i<50;i++){const x=path.join(d,'a');fs.mkdirSync(x);const a=fs.lstatSync(x,{bigint:true}).ino;fs.rmdirSync(x);fs.mkdirSync(x);if(fs.lstatSync(x,{bigint:true}).ino===a)dirReuse++;fs.rmdirSync(x);
     const f=path.join(d,'f');fs.writeFileSync(f,'a');const b=fs.lstatSync(f,{bigint:true}).ino;fs.unlinkSync(f);fs.writeFileSync(f,'a');if(fs.lstatSync(f,{bigint:true}).ino===b)fileReuse++;fs.unlinkSync(f);}
   }finally{fs.rmSync(d,{recursive:true,force:true});}
   rec.unpinnedReuse={dirs:dirReuse+'/50',files:fileReuse+'/50'};
   // Pinned: with a descriptor held, the recreated directory never reuses the inode.
   let pinnedReuse=0;const d2=fs.mkdtempSync(path.join(TMP,'claude23-reuse-'));
   try{for(let i=0;i<50;i++){const x=path.join(d2,'a');fs.mkdirSync(x);const fd=fs.openSync(x,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY);const a=fs.fstatSync(fd,{bigint:true}).ino;
     fs.rmdirSync(x);fs.mkdirSync(x);if(fs.lstatSync(x,{bigint:true}).ino===a)pinnedReuse++;fs.closeSync(fd);fs.rmdirSync(x);}}finally{fs.rmSync(d2,{recursive:true,force:true});}
   rec.pinnedReuse=pinnedReuse+'/50'; }
 note('recreation',rec);
 const modes={};
 for(const m of [0o400,0o600,0o700,0o4600,0o640,0o604,0o610,0o602,0o666,0o000])
   modes[m.toString(8).padStart(4,'0')]=withFixture(h=>{fs.chmodSync(P(h,'source/pq18-plan-authority.json'),m);return r(()=>observeInventory(h,'1'));});
 note('file_modes',modes);

 // ---------- C. Disposal ----------
 const disp={};
 { const h=createDisposable();populate(h);fs.chmodSync(P(h,'store/record.json'),0);fs.mkdirSync(P(h,'store/deep'),{mode:0o700});fs.mkdirSync(P(h,'store/deep/deeper'),{mode:0o700});
   fs.writeFileSync(P(h,'store/deep/deeper/f'),'x');fs.chmodSync(P(h,'store/deep/deeper'),0);fs.chmodSync(P(h,'store/deep'),0);fs.chmodSync(P(h,'store'),0);fs.chmodSync(h.root,0);
   disp.restrictiveNested=r(()=>disposeDisposable(h));disp.restrictiveGone=!fs.existsSync(h.root); }
 { const outside=fs.mkdtempSync(path.join(TMP,'claude23-outside-'));fs.writeFileSync(path.join(outside,'keep'),'k',{mode:0o600});fs.chmodSync(outside,0o500);
   const t0=findTree(outside);const st0tree=stableTree(outside);const st0=fs.statSync(outside).mode;
   const h=createDisposable();populate(h);fs.symlinkSync(outside,P(h,'store/link'));fs.linkSync(path.join(outside,'keep'),P(h,'authority/hard'));
   disp.symlinkAndHardlink=r(()=>disposeDisposable(h));disp.outsideTreeUnchangedExceptLinkCountAndCtime=stableTree(outside)===st0tree;disp.outsideKeepLinkCount=fs.statSync(path.join(outside,'keep')).nlink;
   disp.outsideModeUnchanged=fs.statSync(outside).mode===st0;fs.chmodSync(outside,0o700);fs.rmSync(outside,{recursive:true,force:true}); }
 { // Replacement root after delete-first (no descriptor on the replacement): refused, replacement preserved; probe cleans it.
   const h=createDisposable();populate(h);const save=fs.mkdtempSync(path.join(TMP,'claude23-save-'));
   fs.cpSync(h.root,path.join(save,'x'),{recursive:true});fs.rmSync(h.root,{recursive:true});fs.cpSync(path.join(save,'x'),h.root,{recursive:true});fs.rmSync(save,{recursive:true});
   const t0=findTree(h.root);disp.deleteFirstRootRead=r(()=>observeInventory(h,'1'));disp.deleteFirstRootDispose=r(()=>disposeDisposable(h));
   disp.replacementPreserved=fs.existsSync(h.root)&&findTree(h.root)===t0;myReplacements.push(h.root);disp.handleRevokedAfterRefusal=r(()=>disposeDisposable(h)); }
 { // Root renamed away, nothing in its place.
   const h=createDisposable();populate(h);const moved=h.root+'-claude23-moved';fs.renameSync(h.root,moved);myReplacements.push(moved);
   const b=fdCount();disp.missingRootDispose=r(()=>disposeDisposable(h));disp.missingRootFdDelta=fdCount()-b; }
 { // Root replaced by a symlink to a probe-owned directory.
   const target=fs.mkdtempSync(path.join(TMP,'claude23-target-'));fs.writeFileSync(path.join(target,'keep'),'k');const t0=findTree(target);
   const h=createDisposable();populate(h);const moved=h.root+'-claude23-moved';fs.renameSync(h.root,moved);myReplacements.push(moved);fs.symlinkSync(target,h.root);myReplacements.push(h.root);
   disp.symlinkRootDispose=r(()=>disposeDisposable(h));disp.symlinkTargetUnchanged=findTree(target)===t0;fs.rmSync(target,{recursive:true,force:true}); }
 disp.forged=r(()=>disposeDisposable(Object.freeze({root:path.join(TMP,'phil-inventory-nonexistent')})));
 note('disposal',disp);

 // ---------- D. No reader writes, rows/identities separation ----------
 const mutators=['writeSync','writeFileSync','appendFileSync','unlinkSync','rmSync','rmdirSync','renameSync','mkdirSync','chmodSync','fchmodSync','ftruncateSync','truncateSync','symlinkSync','linkSync','utimesSync','futimesSync','copyFileSync','chownSync','fchownSync','lchownSync','cpSync'];
 const sep=withFixture(h=>{const saved={};const calls=[];for(const m of mutators){saved[m]=fs[m];fs[m]=function(...a){calls.push(m);return saved[m].apply(this,a);};}
   const so=fs.openSync;const flags=[];fs.openSync=function(f,fl,...a){flags.push(fl);return so.call(this,f,fl,...a);};
   const t0=findTree(h.root);let res;try{res=observeInventory(h,'1');}finally{for(const m of mutators)fs[m]=saved[m];fs.openSync=so;}
   const C=fs.constants;
   return {writeCalls:calls,opens:flags.length,allReadOnlyNoFollowNonblock:flags.every(f=>(f&(C.O_WRONLY|C.O_RDWR|C.O_CREAT|C.O_TRUNC|C.O_APPEND))===0&&(f&C.O_NOFOLLOW)&&(f&C.O_NONBLOCK)),
     totalOpens:flags.length,directoryOpens:flags.filter(f=>f&C.O_DIRECTORY).length,fileOpens:flags.filter(f=>!(f&C.O_DIRECTORY)).length,regularRows:res.rows.filter(x=>x.type==='regular').length,treeUnchanged:findTree(h.root)===t0,rowKeys:Object.keys(res.rows[0]),identityKeys:Object.keys(res.identities[0]),
     model:(()=>{const m=createModel(roots,{context:structuredClone(context),inventory:res.rows.map(x=>({...x}))}).acquire();return m.decide(m.confirmation).status;})(),
     modelWithIdentities:r(()=>createModel(roots,{context:structuredClone(context),inventory:res.rows.map((x,i)=>({...x,...res.identities[i]}))}).acquire())};});
 note('reader_separation',sep);

 // ---------- E. Real ext4 timing: repeated reads (no metadata masking) ----------
 const target='store/metadata.json';
 const trial=(where)=>withFixture(h=>{
   const file=P(h,target);const orig=fs.readFileSync(file);let w0=false,done=false,opens=0,dirs=0,b1=null,extraOpens=0;
   const sl=fs.lstatSync,so=fs.openSync,sd=fs.opendirSync;
   const flip=k=>{const b=Buffer.from(orig);b[b.length-1-k]^=1;const fd=so(file,'r+');fs.writeSync(fd,b,0,b.length,0);fs.closeSync(fd);return b;};
   const restore=()=>{const fd=so(file,'r+');fs.writeSync(fd,orig,0,orig.length,0);fs.closeSync(fd);};
   fs.lstatSync=function(f,...a){if(!w0&&f===file){w0=true;flip(0);}return sl.call(this,f,...a);};
   fs.openSync=function(f,...a){if(f===file&&!done){opens++;
       if(where==='beforeBoth'&&opens===1){done=true;b1=flip(1);}
       if(where==='betweenReads'&&opens===2){done=true;b1=flip(1);}
       if(where==='restoreBetweenReads'&&opens===2){done=true;flip(1);restore();b1=orig;}}
       if(f===file&&opens>2)extraOpens++;
     return so.call(this,f,...a);};
   fs.opendirSync=function(...a){dirs++;if(where==='afterSecondRead'&&!done&&dirs===7){done=true;b1=flip(1);}return sd.apply(this,a);};
   let res,err=null;try{res=observeInventory(h,'1');}catch(e){err=e.message;}finally{fs.lstatSync=sl;fs.openSync=so;fs.opendirSync=sd;}
   const disk=fs.readFileSync(file);
   return {opens,injected:done,accepted:!err,returnedEqualsDisk:res?res.rows.find(x=>x.name===target).value.equals(disk):null,
     returnedEqualsEnumerationState:res&&w0?res.rows.find(x=>x.name===target).value.equals((()=>{const b=Buffer.from(orig);b[b.length-1]^=1;return b;})()):null};});
 const timing={};
 for(const where of ['beforeBoth','betweenReads','restoreBetweenReads','afterSecondRead']){
   let injected=0,accepted=0,stale=0,enumState=0,opensSeen=new Set();const N=40;
   for(let i=0;i<N;i++){const t=trial(where);opensSeen.add(t.opens);if(t.injected)injected++;if(t.accepted){accepted++;if(t.returnedEqualsDisk===false)stale++;if(t.returnedEqualsEnumerationState)enumState++;}}
   timing[where]={readerOpensOfTargetPerTrial:[...opensSeen],trials:N,injected,accepted,acceptedButNotCurrentOnDisk:stale,acceptedEqualToEnumerationTimeBytes:enumState};
 }
 note('repeated_reads_ext4',timing);
 // Timestamp sample (same method as the suite's measure(): alternating 1-byte rewrites).
 { const d=fs.mkdtempSync(path.join(TMP,'claude23-clock-'));const f=path.join(d,'c');fs.writeFileSync(f,'a');let prev=fs.lstatSync(f,{bigint:true}),unchanged=0,min=null;
   try{for(let i=0;i<200;i++){fs.writeFileSync(f,i%2?'a':'b');const now=fs.lstatSync(f,{bigint:true});const dl=now.ctimeNs-prev.ctimeNs;if(dl===0n&&now.mtimeNs===prev.mtimeNs)unchanged++;if(dl>0n&&(min===null||dl<min))min=dl;prev=now;}}
   finally{fs.rmSync(d,{recursive:true,force:true});}
   note('clock_sample',{fs:execFileSync('sh',['-c','df -T "$1" | tail -1 | awk \'{print $2}\'','x',TMP]).toString().trim(),rewrites:200,unchangedTimes:unchanged,minPositiveCtimeDeltaNs:min===null?null:String(min)}); }

 out.disposeLog={ok:disposeLog.filter(x=>x==='ok').length,other:disposeLog.filter(x=>x!=='ok')};
 out.fdDeltaOverall=fdCount()-base0;
 out.leftoverDeltaBeforeProbeCleanup=leftovers()-left0;
 console.log('disposeLog',JSON.stringify(out.disposeLog),'fdDeltaOverall',out.fdDeltaOverall,'leftoverDeltaBeforeProbeCleanup',out.leftoverDeltaBeforeProbeCleanup);
 fs.writeFileSync(OUT,JSON.stringify(out,null,2));
}finally{
 // Clean the probe's own replacements (fixture paths that disposal correctly refused to touch).
 for(const p of myReplacements){try{const s=fs.lstatSync(p);if(s.isSymbolicLink())fs.unlinkSync(p);else{execFileSync('chmod',['-R','u+rwX',p]);fs.rmSync(p,{recursive:true,force:true});}}catch{}}
 fs.rmSync(work,{recursive:true,force:true});
 console.log('leftoverAfterProbeCleanup',leftovers()-0);
}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
