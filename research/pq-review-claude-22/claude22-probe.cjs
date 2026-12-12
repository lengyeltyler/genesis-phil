'use strict';
// Claude review 22 independent probe for 24d4468. Disposable mkdtemp fixtures only; simulated holds; no real paths, locks or recovery.
const assert=require('node:assert/strict'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {execFileSync}=require('node:child_process');
const BUNDLE=require.resolve('./journal-v3-bundle.cjs'),INV=require.resolve('./journal-v3-inventory.cjs'),DISP=require.resolve('./journal-v3-disposable.cjs');
const {createModel}=require(BUNDLE);
const {createDisposable}=require(DISP);
const {observeInventory}=require(INV);
const {layout}=require('./journal-v3-layout.cjs');
const {bundleFixture}=require('./journal-v3-bundle-fixtures.cjs');
const [OUT,DUMP]=process.argv.slice(2);
const out={};const note=(k,v)=>{out[k]=v;console.log(k,JSON.stringify(v).slice(0,1500));};
const res=fn=>{try{const r=fn();return r&&r.status?(r.status+(r.reason?':'+r.reason:'')+(r.label?':'+r.label:'')):(r===undefined?'returned':'returned:'+typeof r);}catch(e){return 'threw:'+e.message.slice(0,60);}};
const fresh=p=>{delete require.cache[p];return require(p);};
(async()=>{const work=fs.mkdtempSync(path.join(os.tmpdir(),'claude22-'));const roots_made=[];try{
 const fx=await bundleFixture(work);
 const {roots,rows,context,before,after}=fx;
 const mk=()=>({context:structuredClone(context),inventory:rows.map(r=>({...r,value:Buffer.isBuffer(r.value)?Buffer.from(r.value):r.value}))});

 // ---------- A. ReviewBundle.v2 ----------
 { const h=createModel(roots,mk()).acquire();
   fs.mkdirSync(DUMP,{recursive:true});
   fs.writeFileSync(path.join(DUMP,'bundle.json'),JSON.stringify(h.review.bundle));
   fs.writeFileSync(path.join(DUMP,'bundleDigest.txt'),h.review.bundleDigest);
   for(const r of rows) if(r.type==='regular') fs.writeFileSync(path.join(DUMP,r.name.replace(/\//g,'__')),r.value);
   note('v2',{schema:h.review.bundle.schema,nonce:h.review.bundle.nonce,nonceShape:/^[0-9a-f]{32}$/.test(h.review.bundle.nonce),bundleKeys:Object.keys(h.review.bundle),decide:res(()=>h.decide(h.confirmation))}); }
 const sep={};
 { const st=mk(),M=createModel(roots,st);const a=M.acquire();const c1=a.confirmation,n1=a.review.bundle.nonce;a.release();
   const b=M.acquire();sep.sameSourceReacquireNewNonce=n1!==b.review.bundle.nonce;sep.oldConfirmOnNew=res(()=>b.decide(c1)); }
 { const a=createModel(roots,mk()).acquire(),b=createModel(roots,mk()).acquire();
   sep.clonedSourcesConcurrent={bothAcquired:true,distinctConfirmations:a.confirmation!==b.confirmation,crossA_on_B:res(()=>b.decide(a.confirmation))};a.release(); }
 { const st=mk();const M1=fresh(BUNDLE).createModel,M2=fresh(BUNDLE).createModel;
   const a=M1(roots,st).acquire(),b=M2(roots,st).acquire();
   sep.freshModulesSameObject={generations:[a.review.bundle.generation,b.review.bundle.generation],bothAcquiredConcurrently:true,
     distinctConfirmations:a.confirmation!==b.confirmation,crossAccepted:res(()=>b.decide(a.confirmation)),ownA:res(()=>a.decide(a.confirmation))}; }
 { const st=mk(),h=createModel(roots,st).acquire();const n=h.review.bundle.nonce;
   sep.nonceStableWithinHold=res(()=>h.decide(h.confirmation));sep.nonceShownInReview=typeof n; }
 note('confirmation_separation',sep);
 // Release on capture failure.
 const rel={};
 { const st=mk(),M=createModel(roots,st);st.inventory.find(r=>r.name==='store/metadata.json').type='symlink';
   rel.knownRefusal=res(()=>M.acquire());st.inventory.find(r=>r.name==='store/metadata.json').type='regular';
   rel.afterKnownRefusalAcquire=res(()=>{const h=M.acquire();return h.decide(h.confirmation);}); }
 { const st=mk(),M=createModel(roots,st);const row=st.inventory.find(r=>r.name==='store/metadata.json');const keep=row.value;
   const det=Buffer.alloc(keep.length);keep.copy(det);det.buffer.transfer();row.value=det;
   rel.detachedBuffer={isBuffer:Buffer.isBuffer(det),acquire:res(()=>M.acquire())};row.value=Buffer.from(keep);
   rel.afterUnexpectedAcquire=res(()=>{const h=M.acquire();return h.decide(h.confirmation);}); }
 { const st=mk(),M=createModel(roots,st);const h=M.acquire();const row=st.inventory.find(r=>r.name==='store/metadata.json');const keep=row.value;
   // Dedicated (non-pooled) allocation: detaching a pooled Buffer would break Node's shared pool.
   const det=Buffer.alloc(keep.length);keep.copy(det);det.buffer.transfer();row.value=det;rel.detachedAtDecide=res(()=>h.decide(h.confirmation));
   row.value=Buffer.from(keep);rel.afterDecideFailureAcquire=res(()=>{const x=M.acquire();return x.decide(x.confirmation);}); }
 note('release',rel);
 // Buffer length overrides.
 const len={};
 for(const [k,f] of Object.entries({over:v=>v.length+8,under:v=>3})){
   const st=mk(),row=st.inventory.find(r=>r.name==='store/metadata.json');const v=row.value,actual=v.byteLength;
   Object.defineProperty(v,'length',{get:()=>f({length:actual,byteLength:actual})});
   Object.defineProperty(v,'byteLength',{get:()=>f({length:actual,byteLength:actual})});
   try{const h=createModel(roots,st).acquire();const e=h.review.bundle.inventory.find(x=>x.name==='store/metadata.json');
     len[k]={size:e.size,actual,digestOfActual:e.digest===crypto.createHash('sha256').update(Buffer.from(v.buffer,v.byteOffset,actual)).digest('hex'),decide:res(()=>h.decide(h.confirmation))};}
   catch(e){len[k]='threw:'+e.message;}
 }
 { const st=mk(),row=st.inventory.find(r=>r.name==='store/metadata.json');const fake=Object.setPrototypeOf({length:3},Buffer.prototype);row.value=fake;len.fakeBufferPrototype=res(()=>createModel(roots,st).acquire()); }
 note('buffer_length',len);

 // ---------- B. Disposable inventory ----------
 const findTree=root=>execFileSync('sh',['-c','cd "$1" && find . -printf "%y %p %i %n %s %m %U %T@ %C@\\n" | LC_ALL=C sort && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum 2>&1; true','x',root]).toString();
 const populate=(handle,list=rows)=>{for(const r of list) if(r.type==='regular') fs.writeFileSync(path.join(handle.root,r.name),r.value,{mode:0o600});};
 const fixture=(list)=>{const h=createDisposable();roots_made.push(h.root);populate(h,list);return h;};
 const wipe=r=>{try{execFileSync('chmod',['-R','u+rwX',r]);}catch{} fs.rmSync(r,{recursive:true,force:true});};
 const observe=(h,op='1')=>{try{return observeInventory(h,op);}catch(e){return 'threw:'+e.message;}};
 const inv={};
 // Write-call trap: record any mutating fs call made while the adapter runs.
 const mutators=['writeSync','writeFileSync','appendFileSync','unlinkSync','rmSync','rmdirSync','renameSync','mkdirSync','chmodSync','fchmodSync','ftruncateSync','truncateSync','symlinkSync','linkSync','utimesSync','futimesSync','copyFileSync','lchownSync','chownSync','fchownSync'];
 const trapped=[];const saved={};let trapping=false;
 for(const m of mutators){saved[m]=fs[m];fs[m]=function(...a){if(trapping)trapped.push(m);return saved[m].apply(this,a);};}
 const savedOpen=fs.openSync;const openFlags=[];
 fs.openSync=function(f,flags,...rest){if(trapping)openFlags.push(flags);return savedOpen.call(this,f,flags,...rest);};
 const watched=(h,op)=>{trapping=true;try{return observe(h,op);}finally{trapping=false;}};
 // Clean.
 { const h=fixture();const t0=findTree(h.root);const r=watched(h,'1');const t1=findTree(h.root);
   const ok=typeof r==='object';
   inv.clean={rows:ok&&r.rows.length,identities:ok&&r.identities.length,rowKeys:ok&&Object.keys(r.rows[0]),identityKeys:ok&&Object.keys(r.identities[0]),
     sorted:ok&&r.rows.map(x=>x.name).join()===[...r.rows.map(x=>x.name)].sort().join(),
     bytesEqualFixture:ok&&r.rows.every(x=>x.type==='error'?rows.find(y=>y.name===x.name).type==='error':x.value.equals(rows.find(y=>y.name===x.name).value)),
     absentIdentity:ok&&r.identities.find(x=>x.name==='store/record.json.staging'),
     identitiesMatchStat:ok&&r.identities.every(x=>x.dev===null||(()=>{const s=fs.lstatSync(path.join(h.root,x.name),{bigint:true});return String(s.dev)===x.dev&&String(s.ino)===x.ino;})()),
     frozen:ok&&Object.isFrozen(r)&&Object.isFrozen(r.rows)&&Object.isFrozen(r.rows[0])&&Object.isFrozen(r.identities),
     bufferIndependent:ok&&r.rows.filter(x=>x.value&&x.value.buffer).every((x,i,a)=>a.every((y,j)=>i===j||x.value.buffer!==y.value.buffer)),
     treeUnchanged:t0===t1};
   if(ok){const st={context:structuredClone(context),inventory:r.rows.map(x=>({...x}))};inv.clean.modelFromRows=res(()=>{const m=createModel(roots,st).acquire();return m.decide(m.confirmation);});
     inv.clean.modelRejectsIdentities=res(()=>createModel(roots,{context:structuredClone(context),inventory:r.rows.map((x,i)=>({...x,...r.identities[i]}))}).acquire());}
   const r2=watched(h,'1');inv.clean.secondReadEqual=typeof r2==='object'&&r2.rows.every((x,i)=>x.type==='error'||x.value.equals(r.rows[i].value));
 }
 inv.writeCallsDuringAdapter=[...new Set(trapped)];
 inv.openFlagsAllReadOnlyNoFollowNonblock=openFlags.every(f=>(f&(fs.constants.O_WRONLY|fs.constants.O_RDWR|fs.constants.O_CREAT|fs.constants.O_TRUNC|fs.constants.O_APPEND))===0&&(f&fs.constants.O_NOFOLLOW)&&(f&fs.constants.O_NONBLOCK));
 inv.opensCounted=openFlags.length;
 // Handle boundary and operation ids.
 { const h=fixture();
   inv.forgedHandle=observe(Object.freeze({root:h.root}));
   inv.otherModuleHandle=observe(fresh(DISP).createDisposable());
   const freshInv=fresh(INV).observeInventory;inv.freshAdapterOriginalHandle=(()=>{try{return typeof freshInv(h,'1');}catch(e){return 'threw:'+e.message;}})();
   for(const op of ['01','0','10001','1.0',' 1',1,'2']) inv['op_'+JSON.stringify(op)]=observe(h,op); }
 // Refusals with independent tree comparison (after harness mutation, before vs after adapter).
 const refusals={};
 const refuse=(name,mutate,op='1')=>{const h=fixture();mutate(h);const t0=findTree(h.root);trapping=true;const r=observe(h,op);trapping=false;const t1=findTree(h.root);
   refusals[name]={result:typeof r==='string'?r:'returned rows',treeUnchanged:t0===t1};};
 const P=(h,n)=>path.join(h.root,n);
 for(const d of ['','source','authority','store','source/pq18-journal-registry','source/pq18-journal-snapshots']) refuse('extraFile:'+(d||'root'),h=>fs.writeFileSync(P(h,path.join(d,'extra')),'x',{mode:0o600}));
 refuse('extraDir:store',h=>fs.mkdirSync(P(h,'store/sub'),{mode:0o700}));
 refuse('secondOperationRegistry',h=>fs.writeFileSync(P(h,'source/pq18-journal-registry/2.json'),'{}',{mode:0o600}));
 refuse('dotfile:store',h=>fs.writeFileSync(P(h,'store/.record.json.swp'),'x',{mode:0o600}));
 refuse('symlinkFile',h=>{fs.unlinkSync(P(h,'store/metadata.json'));fs.symlinkSync(P(h,'authority/metadata.json'),P(h,'store/metadata.json'));});
 refuse('danglingSymlinkOptional',h=>fs.symlinkSync(P(h,'nowhere'),P(h,'store/record.json.staging')));
 refuse('fifoOptional',h=>execFileSync('mkfifo',['-m','600',P(h,'store/record.json.staging')]));
 refuse('fifoRequired',h=>{fs.unlinkSync(P(h,'store/metadata.json'));execFileSync('mkfifo',['-m','600',P(h,'store/metadata.json')]);});
 refuse('directoryOptional',h=>fs.mkdirSync(P(h,'store/record.json.staging'),{mode:0o700}));
 refuse('hardLink',h=>fs.linkSync(P(h,'store/metadata.json'),P(h,'authority/extra-link')));
 refuse('hardLinkWithinAllowedNames',h=>{fs.linkSync(P(h,'store/record.json'),P(h,'store/record.json.staging'));});
 refuse('missingRequired',h=>fs.unlinkSync(P(h,'store/metadata.json')));
 refuse('chmod000OptionalTemp',h=>{fs.writeFileSync(P(h,'store/record.json.staging'),fx.after,{mode:0o600});fs.chmodSync(P(h,'store/record.json.staging'),0);});
 refuse('chmod000Required',h=>fs.chmodSync(P(h,'store/metadata.json'),0));
 refuse('dirGroupReadable',h=>fs.chmodSync(P(h,'store'),0o750));
 refuse('rootGroupReadable',h=>fs.chmodSync(h.root,0o710));
 refuse('dirNoExecute',h=>fs.chmodSync(P(h,'authority'),0o600));
 refuse('oversizeMarker',h=>fs.writeFileSync(P(h,'source/pq18-plan-authority.json'),Buffer.alloc(4097,32)));
 refuse('recreatedNamespace',h=>{const keep=fs.readFileSync(P(h,'authority/metadata.json'));fs.rmSync(P(h,'authority'),{recursive:true});fs.mkdirSync(P(h,'authority'),{mode:0o700});fs.writeFileSync(P(h,'authority/metadata.json'),keep,{mode:0o600});});
 refuse('symlinkNamespace',h=>{fs.renameSync(P(h,'authority'),P(h,'authority-real'));fs.symlinkSync(P(h,'authority-real'),P(h,'authority'));});
 refuse('worldWritableFileMode',h=>fs.chmodSync(P(h,'store/metadata.json'),0o666));
 // Accepted boundaries.
 const acc={};
 const accept=(name,mutate)=>{const h=fixture();mutate(h);const t0=findTree(h.root);const r=observe(h,'1');acc[name]={result:typeof r==='string'?r:'rows',treeUnchanged:t0===findTree(h.root),
   temp:typeof r==='object'?r.rows.find(x=>x.name==='store/record.json.staging').type+':'+(r.rows.find(x=>x.name==='store/record.json.staging').value?.length??'-'):null};};
 accept('emptyTemp',h=>fs.writeFileSync(P(h,'store/record.json.staging'),'',{mode:0o600}));
 accept('markerExactly4096',h=>fs.writeFileSync(P(h,'source/pq18-plan-authority.json'),Buffer.alloc(4096,32)));
 accept('allOptionalAbsent',h=>{fs.unlinkSync(P(h,'store/record.json'));fs.unlinkSync(P(h,'source/pq18-journal-snapshots/1.json'));});
 accept('worldWritableFileMode',h=>fs.chmodSync(P(h,'store/metadata.json'),0o666));
 note('handle_and_ops',Object.fromEntries(Object.entries(inv).filter(([k])=>k.startsWith('forged')||k.startsWith('other')||k.startsWith('fresh')||k.startsWith('op_'))));
 note('clean',inv.clean);note('adapter_calls',{writeCalls:inv.writeCallsDuringAdapter,allOpensReadOnlyNoFollowNonblock:!!inv.openFlagsAllReadOnlyNoFollowNonblock,opens:inv.opensCounted,mutatingCallsDuringRefusals:[...new Set(trapped)]});
 note('refusals',refusals);note('accepted',acc);
 out.inventory={...inv};

 // Mid-read injections via a wrapper on readSync (probe only; adapter unchanged).
 const mid={};
 const savedRead=fs.readSync;
 const during=(name,target,mutate)=>{const h=fixture();let done=false;
   fs.readSync=function(fd,buf,off,len,pos){const r=savedRead.call(this,fd,buf,off,len,pos);
     if(!done&&pos===0&&len>0){try{const s=fs.fstatSync(fd);const t=fs.statSync(P(h,target));if(s.ino===t.ino){done=true;mutate(h);}}catch{}}return r;};
   const t0=findTree(h.root);let r;try{r=observe(h,'1');}finally{fs.readSync=savedRead;}
   mid[name]={injected:done,result:typeof r==='string'?r:'rows',bytesMatchDisk:typeof r==='object'?r.rows.find(x=>x.name===target).value.equals(fs.readFileSync(P(h,target))):null};};
 const sameSize=(h,n)=>{const b=fs.readFileSync(P(h,n));b[b.length-1]^=1;const fd=fs.openSync(P(h,n),'r+');fs.writeSync(fd,b.subarray(b.length-1),0,1,b.length-1);fs.closeSync(fd);};
 during('appendDuringRead','store/metadata.json',h=>fs.appendFileSync(P(h,'store/metadata.json'),'x'));
 during('renameSwapDuringRead','store/metadata.json',h=>{fs.writeFileSync(P(h,'store/m.tmp'),fs.readFileSync(P(h,'store/metadata.json')),{mode:0o600});fs.renameSync(P(h,'store/m.tmp'),P(h,'store/metadata.json'));});
 during('sameSizeLastByteAfterRead','store/metadata.json',h=>sameSize(h,'store/metadata.json'));
 during('newFileDuringRead','store/metadata.json',h=>fs.writeFileSync(P(h,'store/extra'),'x',{mode:0o600}));
 during('optionalAppearsDuringRead','store/metadata.json',h=>fs.writeFileSync(P(h,'store/record.json.staging'),'',{mode:0o600}));
 note('mid_read',mid);
 for(const m of mutators) fs[m]=saved[m];fs.openSync=savedOpen;
 // Same-tick residual: W0 just before enumeration lstat of the target, W1 (same size) just before its read.
 { const savedL=fs.lstatSync,savedR=fs.readSync;let accepted=0,detected=0,trials=0,tornBytes=0;
   for(let i=0;i<60;i++){const h=fixture();const target=P(h,'store/metadata.json');const orig=fs.readFileSync(target);let w0=false,w1=false,phase=0;
     const flip=(k)=>{const b=Buffer.from(orig);b[b.length-1-k]^=1;const fd=savedOpen(target,'r+');saved.writeSync(fd,b,0,b.length,0);fs.closeSync(fd);return b;};
     let b0,b1;
     fs.lstatSync=function(f,...a){if(!w0&&f===target){w0=true;b0=flip(0);}return savedL.call(this,f,...a);};
     fs.readSync=function(fd,buf,off,len,pos){if(!w1&&w0&&pos===0&&len===orig.length){try{if(fs.fstatSync(fd).ino===savedL(target).ino){w1=true;b1=flip(1);}}catch{}}return savedR.call(this,fd,buf,off,len,pos);};
     let r;try{r=observeInventory(h,'1');}catch{r=null;}finally{fs.lstatSync=savedL;fs.readSync=savedR;}
     if(w0&&w1){trials++;if(r){accepted++;const v=r.rows.find(x=>x.name==='store/metadata.json').value;if(v.equals(b1)&&!v.equals(b0))tornBytes++;}else detected++;}
     wipe(h.root);}
   note('same_tick_residual',{trials,acceptedAfterSameSizeRewriteBetweenEnumerationAndRead:accepted,detected,acceptedBytesWereSecondWriteNotEnumerationState:tornBytes}); }
 // Timestamp granularity on this filesystem (harness writes on a throwaway file).
 { const g=fixture();const f=P(g,'store/metadata.json');const samples=[];let equal=0;
   for(let i=0;i<200;i++){const a=fs.statSync(f,{bigint:true});sameSize(g,'store/metadata.json');const b=fs.statSync(f,{bigint:true});
     if(a.ctimeNs===b.ctimeNs&&a.mtimeNs===b.mtimeNs&&a.size===b.size&&a.ino===b.ino)equal++;if(i<3)samples.push(String(b.ctimeNs));}
   const deltas=[];let prev=fs.statSync(f,{bigint:true}).ctimeNs;for(let i=0;i<50;i++){sameSize(g,'store/metadata.json');const c=fs.statSync(f,{bigint:true}).ctimeNs;if(c!==prev)deltas.push(Number(c-prev));prev=c;}
   note('timestamp_granularity',{fs:execFileSync('sh',['-c','df -T "$1" | tail -1 | awk \'{print $2}\'','x',g.root]).toString().trim(),kernel:os.release(),
     sameSizeWritesWithIdenticalMetadata:equal+'/200',ctimeSamples:samples,nonzeroDeltasNs:deltas.slice(0,6)}); }
 // Cleanup: count disposable directories left behind (the adapter never removes; tests and this probe remove theirs).
 for(const r of roots_made) wipe(r);
 out.cleanup={removedByProbe:roots_made.length,leftoverPhilInventoryDirs:fs.readdirSync(fs.realpathSync(os.tmpdir())).filter(n=>n.startsWith('phil-inventory-')).length};
 console.log('cleanup',JSON.stringify(out.cleanup));
 // KDF during adapter: none.
 { let n=0;const o=crypto.scryptSync;crypto.scryptSync=(...a)=>{n++;return o(...a);};const h=fixture();observe(h,'1');crypto.scryptSync=o;out.adapterScrypt=n;wipe(h.root);console.log('adapterScrypt',n); }
 for(const m of mutators) fs[m]=saved[m];fs.openSync=savedOpen;
 fs.writeFileSync(OUT,JSON.stringify(out,null,2));
}finally{for(const r of roots_made){try{execFileSync('chmod',['-R','u+rwX',r]);}catch{} fs.rmSync(r,{recursive:true,force:true});}fs.rmSync(work,{recursive:true,force:true});}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
