// Offline local recovery. Never signs, broadcasts, repairs witnesses or guesses a backup.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict'),D=require('../pq-16/storage.cjs'),J=require('./journal.cjs'),L=require('./lock.cjs'),Records=require('../pq-16/records.cjs');
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),json=x=>JSON.stringify(x);
function rootOf(dir){const root=fs.realpathSync(dir),s=fs.statSync(root);assert(s.isDirectory()&&(s.mode&0o077)===0,'private session directory required');if(process.getuid)assert.equal(s.uid,process.getuid());return root;}
function guarded(dir,fn){const root=rootOf(dir);L.requirePlacement(root);const g=L.acquire(path.join(root,'recovery.guard'),'recovery-guard');let ok=false,result;try{result=fn(root);ok=true;}finally{try{L.release(g);}catch(e){if(ok)throw e;}}return result;}
function read(root,relative){assert(!path.isAbsolute(relative)&&!relative.split('/').includes('..'));let file=root;for(const part of relative.split('/')){file=path.join(file,part);assert(!fs.lstatSync(file).isSymbolicLink(),'symlink refused');}const s=fs.statSync(file);assert(s.isFile()&&s.size<=4*1024*1024&&(s.mode&0o077)===0,'private regular file required');if(process.getuid)assert.equal(s.uid,process.getuid());return fs.readFileSync(file);}
function exists(root,relative){try{fs.lstatSync(path.join(root,relative));return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
// PQ-17: owner liveness comes from lock.cjs identity classification, never a bare PID lookup.
function lockInfo(root,file){const bytes=read(root,file),c=L.classifyBytes(bytes);return {file,status:c.status,reason:c.reason,owner:c.owner,hash:hash(bytes)};}
function signerSummary(bytes,password){
 const b=JSON.parse(bytes);assert.equal(b.schema,'Phil.PQ16.EncryptedLabSigner.v1');assert.deepEqual(b.kdf,{name:'scrypt',N:32768,r:8,p:1});
 for(const [k,n]of [['salt',16],['iv',12],['tag',16]])assert(new RegExp('^[0-9a-f]{'+n*2+'}$').test(b[k]));
 const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>json(k)+':'+canonical(x[k])).join(',')+'}':json(x);
 const key=crypto.scryptSync(password,Buffer.from(b.salt,'hex'),32,{N:32768,r:8,p:1,maxmem:64*1024*1024});let plain;
 try{const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(b.iv,'hex'));d.setAAD(Buffer.from(canonical({schema:b.schema,kdf:b.kdf,salt:b.salt,iv:b.iv})));d.setAuthTag(Buffer.from(b.tag,'hex'));plain=Buffer.concat([d.update(Buffer.from(b.ciphertext,'hex')),d.final()]);const state=JSON.parse(plain);assert.equal(state.schema,'Phil.PQ16.LabState.v1');return {id:state.id,revision:state.revision,publicKey:state.publicKey,enrollment:state.enrollment};}finally{key.fill(0);if(plain)plain.fill(0);}
}
function inspectUnlocked(root,password){
 const locks=[],issues=[],fingerprints={};
 const remember=file=>{const b=read(root,file);fingerprints[file]=hash(b);return b;};
 // The service must be stopped before inspecting mutable state.
 if(exists(root,'service.lock')){const lock=lockInfo(root,'service.lock');locks.push(lock);if(!L.isStale(lock.status))return {schema:'Phil.PQ17.RecoveryPlan.v1',id:null,canQuarantine:false,locks,issues:[{code:'SERVICE_NOT_CONFIRMED_STOPPED',status:lock.status,reason:lock.reason,message:'Stop the coordinator before offline recovery. Only an owner proven stopped on this host can be cleared.'}]};}
 let meta,state;
 try{meta=JSON.parse(remember('metadata.json'));state=D.unseal(JSON.parse(remember('keys.json')),password);assert.equal(state.schema,'Phil.PQ16.KeyMaterial.v1');assert.equal(state.sessionId,meta.sessionId);state.operations=[];const od=path.join(root,'operations');assert(!fs.lstatSync(od).isSymbolicLink());for(const f of fs.readdirSync(od).filter(f=>/^[1-9][0-9]*\.json$/.test(f))){const record=D.unseal(JSON.parse(remember('operations/'+f)),password);assert.equal(record.schema,'Phil.PQ16.Operation.v1');assert.equal(record.sessionId,state.sessionId);assert.deepEqual(record.enrollment,meta.enrollment);assert.equal(record.operation.id,f.slice(0,-5));state.operations.push(record.operation);}const index=D.unseal(JSON.parse(remember('operations-index.json')),password);assert.equal(index.schema,'Phil.PQ16.OperationIndex.v1');assert.equal(index.sessionId,state.sessionId);assert(Number.isSafeInteger(index.count)&&index.count>=0&&index.count<=10000);assert(state.operations.length>=index.count);state.operations.sort((a,b)=>Number(a.id)-Number(b.id)).forEach((op,i)=>assert.equal(op.id,String(i+1)));assert.deepEqual(state.enrollment,meta.enrollment);assert.deepEqual(state.secrets.devices.map(d=>d.slot),[0,2]);}
 catch{issues.push({code:'VAULT_UNREADABLE',message:'Password, vault authentication, metadata or file access failed. Preserve the session; no reset or overwrite is offered.'});}
 for(const slot of [0,2]){
  const sf='signers/state/'+slot+'.json',wf='signers/witness/'+slot+'.json';
  if(exists(root,sf+'.lock'))locks.push(lockInfo(root,sf+'.lock'));
  try{
   const bytes=remember(sf),w=JSON.parse(remember(wf));assert.equal(w.schema,'Phil.PQ16.Witness.v1');assert.equal(w.ciphertextHash,hash(bytes),'pair mismatch');
   if(state){const d=state.secrets.devices.find(d=>d.slot===slot),s=signerSummary(bytes,d.password);assert.equal(s.publicKey,meta.keys[slot]);assert.equal(s.id,w.id);assert.equal(s.revision,w.revision);assert.deepEqual(s.enrollment,meta.enrollment);}
  }catch{issues.push({code:'SIGNER_PAIR_UNVERIFIED',slot,message:'Signer state and witness are missing, mismatched or unreadable. Do not regenerate a witness or select an older file automatically.'});}
 }
 const journalDir=path.join(root,'journal');if(fs.existsSync(journalDir)){
  assert(!fs.lstatSync(journalDir).isSymbolicLink(),'journal directory symlink');const files=fs.readdirSync(journalDir);assert(files.length<=4*Records.MAX_OPERATIONS+64,'too many journal entries');
  for(const f of files){
   const relative='journal/'+f;
   if(/^[1-9][0-9]*\.json\.(action-lock|lock)$/.test(f))locks.push(lockInfo(root,relative));
   if(/^[1-9][0-9]*\.json$/.test(f)){
    try{remember(relative);if(state){const record=J.read(path.join(root,relative),meta.trusted),op=state.operations.find(op=>op.id===f.slice(0,-5));assert(op,'unmatched journal');assert.equal(record.digest,op.digest);assert.deepEqual(record.request,op.request);}}
    catch{issues.push({code:'JOURNAL_UNVERIFIED',file:relative,message:'Journal cannot be matched to the encrypted intent. Preserve it; do not discard or rebroadcast it.'});}
   }
  }
 }
 if(state)for(const op of state.operations){assert(/^[1-9][0-9]*$/.test(op.id),'invalid operation ID');if(op.hash&&!exists(root,'journal/'+op.id+'.json'))issues.push({code:'MISSING_SUBMISSION_JOURNAL',message:'A saved submission has no journal. Do not replace it with a new transaction.'});}
 for(const d of ['','signers/state','journal'])for(const t of L.strayOwnerTemps(path.join(root,d)))locks.push(lockInfo(root,d?d+'/'+t:t));
 for(const lock of locks){fingerprints[lock.file]=lock.hash;if(!L.isStale(lock.status))issues.push({code:L.issueCode(lock.status),file:lock.file,status:lock.status,reason:lock.reason,message:'Lock owner is not proven stopped on this host. Clearance is refused; preserve the file.'});}
 const id=hash(Buffer.from(json(Object.fromEntries(Object.entries(fingerprints).sort()))));
 return {schema:'Phil.PQ17.RecoveryPlan.v1',id,canQuarantine:issues.length===0&&locks.length>0,locks,issues,fingerprints,notice:'Offline consistency checks only. Successful checks do not establish freshness, prevent paired rollback, or prove chain finality. Lock liveness assumes the PQ-17 single-host local-filesystem model.'};
}
function inspect(dir,password){return guarded(dir,root=>inspectUnlocked(root,password));}
function evidenceRoot(root){const archive=path.join(root,'recovery-evidence');if(exists(root,'recovery-evidence')){const st=fs.lstatSync(archive);assert(st.isDirectory()&&!st.isSymbolicLink()&&(st.mode&0o077)===0,'private evidence directory required');}else fs.mkdirSync(archive,{mode:0o700});return archive;}
// Moves only locks/owner temps that the reviewed plan proved stale, under the recovery guard, after an exact-bytes
// re-check. Never signs, broadcasts, repairs, deletes or reconstructs wallet state. Interrupted runs leave a manifest
// without complete.json; re-running inspect produces a fresh plan for whatever remains.
function quarantine(dir,password,expectedId,approval){return guarded(dir,root=>{
 const plan=inspectUnlocked(root,password);assert(plan.canQuarantine,'recovery is blocked');assert.equal(plan.id,expectedId,'session changed; review a fresh plan');assert.equal(approval,'QUARANTINE '+expectedId,'exact plan confirmation required');
 const dest=fs.mkdtempSync(path.join(evidenceRoot(root),'locks-'));fs.chmodSync(dest,0o700);
 D.atomic(path.join(dest,'manifest.json'),{schema:'Phil.PQ17.LockEvidence.v1',plan,startedAt:new Date().toISOString()});const moved=[];
 for(const lock of [...plan.locks].sort((a,b)=>(a.file==='service.lock')-(b.file==='service.lock'))){L.moveReviewedStale(path.join(root,lock.file),lock.hash,path.join(dest,lock.file.replaceAll('/','__')));moved.push(lock.file);}
 D.atomic(path.join(dest,'complete.json'),{schema:'Phil.PQ17.LockEvidenceComplete.v1',moved});
 return {quarantined:moved,evidence:dest,next:'Start the PQ-17 coordinator, unlock, then reconcile. Nothing was signed or broadcast.'};
});}
// A guard left by an interrupted recovery or service start: read-only review, then exact-hash confirmed takeover.
function reviewGuard(dir){const root=rootOf(dir);L.requirePlacement(root);if(!exists(root,'recovery.guard'))return {present:false};const info=lockInfo(root,'recovery.guard');return {present:true,...info,canTakeOver:L.isStale(info.status),approval:'TAKEOVER '+info.hash};}
function takeoverGuard(dir,expectedHash,approval){const root=rootOf(dir);L.requirePlacement(root);assert.equal(approval,'TAKEOVER '+expectedHash,'exact guard confirmation required');const archive=evidenceRoot(root);return {movedTo:L.takeoverStaleGuard(path.join(root,'recovery.guard'),expectedHash,path.join(archive,'guard-takeovers'),path.join(archive,'guards')).dest,next:'Run recovery inspection again; nothing else was changed.'};}
// Release no longer takes the guard: it only removes this process's own exact lock instance (lock.cjs I4).
function acquireService(dir){return guarded(dir,root=>{const h=L.acquire(path.join(root,'service.lock'),'coordinator-service');return ()=>L.release(h);});}
module.exports={inspect,quarantine,acquireService,reviewGuard,takeoverGuard};
