'use strict';
// Confirmed quarantine only. No transaction, key, signer or RPC APIs.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const L=require('../pq-17/lock.cjs'),F=require('./evidence-files.cjs'),{limits}=require('./plan-store.cjs');
const LOCKS=['plan.lock','plan.action-lock','service.lock'];
const PURPOSES={'plan.lock':['plan-write'],'plan.action-lock':['plan-action'],'service.lock':['disconnected-plan-session'],'recovery.guard':['plan-store-start','plan-store-recovery']};
const MAX_FILES=256,MAX_BYTES=16*1024*1024,MAX_LOCKS=16;
const hash=x=>F.sha(Buffer.from(JSON.stringify(x))),freeze=x=>{if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;};
function exists(file){try{fs.lstatSync(file);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
function rootOf(dir){const root=F.privatePath(dir,true);L.requirePlacement(root);const b=F.read(path.join(root,'metadata.json'),4096),m=JSON.parse(b);assert.deepEqual(Object.keys(m).sort(),['kind','schema','sourceSessionId','storeId']);assert.equal(m.schema,'Phil.PQ18.Session.v2');assert.equal(m.kind,'disconnected-plan-store');assert(/^[0-9a-f]{64}$/.test(m.storeId)&&/^[0-9a-f]{64}$/.test(m.sourceSessionId));return {root,storeId:m.storeId,metadataHash:F.sha(b)};}
function sync(dir){const fd=fs.openSync(dir,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function archiveBudget(root,reserveFiles=0,reserveBytes=0){
  const dir=path.join(root,'recovery-evidence');let files=0,bytes=0,dirs=0;
  function walk(d,depth){assert(depth<=3);F.privatePath(d,true);for(const n of fs.readdirSync(d)){const p=path.join(d,n),st=fs.lstatSync(p);assert(!st.isSymbolicLink());if(st.isDirectory()){assert(++dirs<=MAX_FILES);walk(p,depth+1);}else{assert(++files+reserveFiles<=MAX_FILES);assert(st.size<=64*1024);F.privatePath(p);bytes+=st.size;assert(bytes+reserveBytes<=MAX_BYTES);}}}
  if(exists(dir))walk(dir,0);assert(files+reserveFiles<=MAX_FILES&&bytes+reserveBytes<=MAX_BYTES);if(reserveFiles)assert(dirs+3<=MAX_FILES,'archive directory budget');return dir;
}
function ensureArchive(root,reserveFiles,reserveBytes){const dir=archiveBudget(root,reserveFiles,reserveBytes);if(!exists(dir)){fs.mkdirSync(dir,{mode:0o700});sync(root);}return dir;}
function write(file,value){const bytes=Buffer.from(JSON.stringify(value));assert(bytes.length<=64*1024);const fd=fs.openSync(file,'wx',0o600);try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}sync(path.dirname(file));}
function lockInfo(root,file){
  const b=F.read(path.join(root,file),64*1024),c=L.classifyBytes(b);let recognized=false;
  try{const o=JSON.parse(b);const target=file.replace(/\.owner-[0-9a-f]{16,32}$/,'');recognized=o.lock===target&&PURPOSES[target]?.includes(o.purpose)===true;}catch{}
  return {file,hash:F.sha(b),status:c.status,recognized,stale:recognized&&L.isStale(c.status)};
}
// Hash data, never repair it. Torn/invalid transactions remain for the store reader to reject.
function snapshot(info){
  const {root}=info,files={},candidates=[];const allowed=new Set(['metadata.json','index.json','records','transaction.staging','index.json.staging','recovery.guard','recovery-evidence',...LOCKS]);
  const names=fs.readdirSync(root);assert(names.length<=32,'too many root artifacts');
  for(const n of names){
    if(!allowed.has(n)){assert(/^(service\.lock|plan\.action-lock|plan\.lock|recovery\.guard)\.owner-[0-9a-f]{16,32}$/.test(n),'unknown store artifact');candidates.push(n);}
    else if(LOCKS.includes(n))candidates.push(n);
    else if(n==='recovery-evidence')archiveBudget(root);
    else if(n==='metadata.json'||n==='index.json'||n==='transaction.staging'||n==='index.json.staging')files[n]=F.sha(F.read(path.join(root,n),n==='metadata.json'?4096:n==='transaction.staging'?limits.MAX_STAGE:limits.MAX_INDEX));
  }
  assert(exists(path.join(root,'index.json')),'missing index');assert.equal(files['metadata.json'],info.metadataHash,'metadata changed');
  const rd=path.join(root,'records'),records=F.inventory(rd,limits.MAX_RECORDS+1);
  for(const n of records){assert(/^[1-9][0-9]*\.json(?:\.staging)?$/.test(n));files['records/'+n]=F.sha(F.read(path.join(rd,n),limits.MAX_RECORD));}
  assert(candidates.length<=MAX_LOCKS);const locks=candidates.sort().map(n=>lockInfo(root,n));
  return {storeId:info.storeId,dataFingerprint:hash(Object.entries(files).sort()),locks};
}
function guarded(dir,fn){const info=rootOf(dir),g=L.acquire(path.join(info.root,'recovery.guard'),'plan-store-recovery');try{return fn(info);}finally{L.release(g);}}
function reviewUnlocked(info){
  // Do not read a live service's changing record set.
  for(const name of LOCKS)if(exists(path.join(info.root,name))){const l=lockInfo(info.root,name);if(!l.stale)return freeze({schema:'Phil.PQ18.LockReview.v1',canQuarantine:false,reason:'owner_not_proven_stopped',locks:[l]});}
  const s=snapshot(info),ok=s.locks.length>0&&s.locks.every(l=>l.stale),id=hash(s);
  return freeze({schema:'Phil.PQ18.LockReview.v1',...s,id,canQuarantine:ok,reason:ok?'stopped_owners':s.locks.length?'owner_not_proven_stopped':'no_locks',executable:false});
}
function reviewLocks(dir){return guarded(dir,reviewUnlocked);}
function quarantine(dir,{reviewId,confirmation}){return guarded(dir,info=>{
  const p=reviewUnlocked(info);assert(p.canQuarantine,'locks not eligible');assert.equal(p.id,reviewId,'review changed');assert.equal(confirmation,'QUARANTINE-PLAN-LOCKS '+reviewId);
  const archive=ensureArchive(info.root,p.locks.length+2,(p.locks.length+2)*64*1024),event=path.join(archive,'locks-'+crypto.randomBytes(16).toString('hex'));fs.mkdirSync(event,{mode:0o700});sync(archive);
  write(path.join(event,'manifest.json'),{schema:'Phil.PQ18.LockQuarantine.v1',review:p});
  const moved=[];for(const l of [...p.locks].sort((a,b)=>(a.file==='service.lock')-(b.file==='service.lock'))){L.moveReviewedStale(path.join(info.root,l.file),l.hash,path.join(event,l.file));moved.push(l.file);}
  assert.equal(snapshot(info).dataFingerprint,p.dataFingerprint,'data changed during quarantine');write(path.join(event,'complete.json'),{moved,dataFingerprint:p.dataFingerprint});
  return freeze({moved,evidence:event,executable:false,next:'Open a new store session; review any staged transaction separately. Old ready plans remain bound to the old session.'});
});}
function reviewGuard(dir){const info=rootOf(dir),file=path.join(info.root,'recovery.guard');if(!exists(file))return freeze({present:false,canTakeOver:false});const lock=lockInfo(info.root,'recovery.guard');if(!lock.stale)return freeze({present:true,canTakeOver:false,lock});
  // No data mutation; a matching stale guard still prevents cooperating startup/recovery.
  const s=snapshot(info),id=hash({storeId:info.storeId,dataFingerprint:s.dataFingerprint,lock});return freeze({present:true,canTakeOver:true,id,lock,storeId:info.storeId,dataFingerprint:s.dataFingerprint});
}
function takeOverGuard(dir,{reviewId,confirmation}){const info=rootOf(dir),p=reviewGuard(dir);assert(p.canTakeOver,'guard not eligible');assert.equal(p.id,reviewId,'guard review changed');assert.equal(confirmation,'TAKEOVER-PLAN-GUARD '+reviewId);
  // Reserve enough for the bounded marker chain and evidence. No implicit lock clearance.
  const archive=ensureArchive(info.root,12,12*64*1024),markers=path.join(archive,'guard-markers'),guards=path.join(archive,'guards');
  for(const d of [markers,guards]){if(exists(d))F.privatePath(d,true);else fs.mkdirSync(d,{mode:0o700});}sync(archive);
  const out=L.takeoverStaleGuard(path.join(info.root,'recovery.guard'),p.lock.hash,markers,guards);
  return freeze({moved:out.moved,evidence:out.dest,executable:false,next:'Review remaining plan-store locks again.'});
}
module.exports={reviewLocks,quarantine,reviewGuard,takeOverGuard,limits:Object.freeze({MAX_FILES,MAX_BYTES,MAX_LOCKS})};
