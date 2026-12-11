'use strict';
// Disconnected one-operation store. No signing, broadcasting or migration API.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const D=require('../pq-16/storage.cjs'),L=require('../pq-17/lock.cjs'),F=require('./evidence-files.cjs'),I=require('./inclusion-journal.cjs');
const MAX_RECORD=512*1024,MAX_STAGE=3*1024*1024,MAX_REVISION=64,MAX_ARCHIVE=32;
const hooks={},hook=n=>{if(hooks[n])hooks[n]();},bytes=x=>Buffer.from(JSON.stringify(x)),hash=x=>F.sha(bytes(x));
function exact(o,k){assert(o&&typeof o==='object'&&!Array.isArray(o));assert.deepEqual(Object.keys(o).sort(),k.split(' ').sort());}
function frozen(x){if(x&&typeof x==='object'){Object.values(x).forEach(frozen);Object.freeze(x);}return x;}
function scope(s){exact(s,'sourceSessionId authorityStoreId operationId binding');for(const k of ['sourceSessionId','authorityStoreId'])assert(/^[0-9a-f]{64}$/.test(s[k]));assert(typeof s.operationId==='string'&&/^[1-9][0-9]*$/.test(s.operationId)&&BigInt(s.operationId)<=10000n);assert(s.binding&&s.binding.chainId==='31337');return s;}
function password(p){assert(typeof p==='string'&&p.length>=16&&p.length<=1024);}
function seal(record,p){const out={schema:'Phil.PQ18.SealedJournal.v1',encrypted:D.seal(record,p)};assert(bytes(out).length<=MAX_RECORD,'sealed journal capacity');return out;}
function decode(envelope,p,expected){password(p);scope(expected);exact(envelope,'schema encrypted');assert.equal(envelope.schema,'Phil.PQ18.SealedJournal.v1');assert(bytes(envelope).length<=MAX_RECORD);const r=D.unseal(envelope.encrypted,p);
 exact(r,'schema scope revision previousHash journal');assert.equal(r.schema,'Phil.PQ18.SealedJournalRecord.v1');assert.deepEqual(r.scope,expected);assert(Number.isSafeInteger(r.revision)&&r.revision>=1&&r.revision<=MAX_REVISION);if(r.revision===1)assert.equal(r.previousHash,null);else assert(/^[0-9a-f]{64}$/.test(r.previousHash));I.validate(r.journal,expected.binding);return frozen(r);}
function transition(old,next,priorHash){assert.deepEqual(next.scope,old.scope);assert.equal(next.revision,old.revision+1);assert.equal(next.previousHash,priorHash);for(const key of ['binding','raw','hash','data','method','request','digest'])assert.deepEqual(next.journal[key],old.journal[key],'original transaction changed');if(old.journal.lastInclusion)assert(next.journal.lastInclusion,'retained inclusion lost');}
function exists(p){try{fs.lstatSync(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
function sync(dir){const fd=fs.openSync(dir,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function write(file,value,max){const b=bytes(value);assert(b.length<=max);const fd=fs.openSync(file,'wx',0o600);try{fs.writeFileSync(fd,b);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}sync(path.dirname(file));}
function initialize({directory,scope:expected,password:p,legacy}){expected=structuredClone(scope(expected));password(p);const journal=I.begin(legacy,expected.binding),record=seal({schema:'Phil.PQ18.SealedJournalRecord.v1',scope:expected,revision:1,previousHash:null,journal},p);
 const parent=F.privatePath(path.dirname(directory),true);L.requirePlacement(parent);assert(!exists(directory));fs.mkdirSync(directory,{mode:0o700});write(path.join(directory,'metadata.json'),{schema:'Phil.PQ18.JournalStore.v1',scope:expected},32768);write(path.join(directory,'record.json'),record,MAX_RECORD);sync(directory);return frozen({executable:false,revision:1});}
function open({directory,scope:expected,password:p}){expected=structuredClone(scope(expected));password(p);const root=F.privatePath(directory,true);L.requirePlacement(root);let closed=false;
 const file=n=>path.join(root,n),read=(n,max)=>JSON.parse(F.read(file(n),max));
 function metadata(){assert(!closed);assert.deepEqual(read('metadata.json',32768),{schema:'Phil.PQ18.JournalStore.v1',scope:expected});}
 function inventory(){const allowed=new Set(['metadata.json','record.json','transaction.staging','record.json.staging','journal.lock','recovery.guard','recovery-evidence']);assert(fs.readdirSync(root).every(n=>allowed.has(n)),'unknown journal artifact');}
 function locked(fn){metadata();const g=L.acquire(file('recovery.guard'),'sealed-journal-recovery');let lock;try{lock=L.acquire(file('journal.lock'),'sealed-journal-operation');}finally{L.release(g);}try{inventory();return fn();}finally{L.release(lock);}}
 function current(){const envelope=read('record.json',MAX_RECORD);return {envelope,record:decode(envelope,p,expected)};}
 function unstaged(){assert(!exists(file('transaction.staging'))&&!exists(file('record.json.staging')),'journal recovery required');}
 function stage(){const raw=F.read(file('transaction.staging'),MAX_STAGE),envelope=JSON.parse(raw);exact(envelope,'schema encrypted');assert.equal(envelope.schema,'Phil.PQ18.SealedJournalStage.v1');const s=D.unseal(envelope.encrypted,p);exact(s,'schema scope before after');assert.equal(s.schema,'Phil.PQ18.JournalTransition.v1');assert.deepEqual(s.scope,expected);
  const before=decode(s.before,p,expected),after=decode(s.after,p,expected);transition(before,after,hash(s.before));const c=current();assert([hash(s.before),hash(s.after)].includes(hash(c.envelope)),'stage does not extend current record');
  if(exists(file('record.json.staging')))assert.equal(F.sha(F.read(file('record.json.staging'),MAX_RECORD)),hash(s.after),'temporary record mismatch');return {s,id:F.sha(raw),after};}
 function finish(t){if(!exists(file('record.json.staging')))write(file('record.json.staging'),t.s.after,MAX_RECORD);hook('afterTemp');fs.renameSync(file('record.json.staging'),file('record.json'));sync(root);hook('afterRecord');fs.unlinkSync(file('transaction.staging'));sync(root);hook('afterClear');}
 function snapshot(){inventory();return Object.fromEntries(['metadata.json','record.json','transaction.staging','record.json.staging'].filter(n=>exists(file(n))).map(n=>[n,F.sha(F.read(file(n),n==='metadata.json'?32768:n==='transaction.staging'?MAX_STAGE:MAX_RECORD))]));}
 function reviewLockUnlocked(){const data=snapshot(),raw=F.read(file('journal.lock'),65536),owner=JSON.parse(raw),c=L.classifyBytes(raw);const eligible=owner.lock==='journal.lock'&&owner.purpose==='sealed-journal-operation'&&L.isStale(c.status);const view={data,lockHash:F.sha(raw),eligible};return frozen({...view,id:hash(view),executable:false});}
 function guarded(fn){metadata();const g=L.acquire(file('recovery.guard'),'sealed-journal-recovery');try{return fn();}finally{L.release(g);}}
 metadata(); // Wrong password is refused before providing a handle, even with a stage.
 decode(read('record.json',MAX_RECORD),p,expected);
 return Object.freeze({
  read:()=>locked(()=>{unstaged();return current().record;}),
  snapshot:()=>locked(()=>{unstaged();const c=current();return frozen({record:c.record,envelope:c.envelope,fingerprint:hash(c.envelope)});}),
  envelope:()=>locked(()=>{unstaged();const c=current();return frozen(structuredClone(c.envelope));}),
  advance:({trusted,observation})=>locked(()=>{unstaged();const old=current();const journal=I.advance(old.record.journal,{trusted,observation});if(hash(journal)===hash(old.record.journal))return frozen({revision:old.record.revision,executable:false,unchanged:true});assert(old.record.revision<MAX_REVISION,'journal revision capacity');const next={schema:'Phil.PQ18.SealedJournalRecord.v1',scope:expected,revision:old.record.revision+1,previousHash:hash(old.envelope),journal};transition(old.record,next,hash(old.envelope));const after=seal(next,p),staged={schema:'Phil.PQ18.SealedJournalStage.v1',encrypted:D.seal({schema:'Phil.PQ18.JournalTransition.v1',scope:expected,before:old.envelope,after},p)};assert(bytes(staged).length<=MAX_STAGE,'stage capacity');write(file('transaction.staging'),staged,MAX_STAGE);hook('afterStage');finish(stage());return frozen({revision:next.revision,executable:false});}),
  reviewRecovery:()=>locked(()=>{const t=stage();return frozen({id:t.id,revision:t.after.revision,executable:false});}),
  recover:({id,confirmation})=>locked(()=>{const t=stage();assert.equal(t.id,id);assert.equal(confirmation,'RECOVER-SEALED-JOURNAL '+id);finish(t);return frozen({revision:t.after.revision,executable:false});}),
  reviewLock:()=>guarded(reviewLockUnlocked),
  quarantineLock:({id,confirmation})=>guarded(()=>{const r=reviewLockUnlocked();assert(r.eligible);assert.equal(r.id,id);assert.equal(confirmation,'QUARANTINE-SEALED-JOURNAL '+id);const archive=file('recovery-evidence');if(!exists(archive)){fs.mkdirSync(archive,{mode:0o700});sync(root);}F.privatePath(archive,true);const names=fs.readdirSync(archive);assert(names.length+2<=MAX_ARCHIVE,'lock evidence capacity');for(const n of names)F.read(path.join(archive,n),65536);const token=crypto.randomBytes(16).toString('hex');write(path.join(archive,token+'.json'),r,65536);L.moveReviewedStale(file('journal.lock'),r.lockHash,path.join(archive,token+'.lock'));assert.deepEqual(snapshot(),r.data);return frozen({executable:false});}),
  close:()=>{assert(!closed);closed=true;}
 });
}
module.exports={initialize,open,decode,limits:{MAX_RECORD,MAX_STAGE,MAX_REVISION,MAX_ARCHIVE},_test:{hooks}};
