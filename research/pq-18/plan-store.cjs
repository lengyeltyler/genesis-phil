'use strict';
// Disconnected persistence experiment. NO RPC, signing, transaction or wallet imports.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const L=require('../pq-17/lock.cjs'),F=require('./evidence-files.cjs');
const MAX_RECORD=60*1024,MAX_STAGE=128*1024,MAX_INDEX=2*1024*1024,MAX_RECORDS=10000,MAX_ATTEMPTS=16;
const hooks=Object.create(null),hook=n=>{if(hooks[n])hooks[n]();};
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const bytes=x=>Buffer.from(canonical(x)),hash=x=>F.sha(bytes(x));
const hex=(s,n)=>assert(typeof s==='string'&&new RegExp('^[0-9a-f]{'+n+'}$').test(s));
const word=s=>assert(typeof s==='string'&&/^0x[0-9a-f]{64}$/.test(s));
const uint=s=>{assert(typeof s==='string'&&/^(0|[1-9][0-9]*)$/.test(s)&&s.length<=78&&BigInt(s)<(1n<<256n));return BigInt(s);};
const exact=(o,keys)=>{assert(o&&typeof o==='object'&&!Array.isArray(o));assert.deepEqual(Object.keys(o).sort(),keys.split(' ').sort());};
function frozen(o){if(o&&typeof o==='object'){Object.values(o).forEach(frozen);Object.freeze(o);}return o;}
function context(c){
  exact(c,'sourceSessionId bindingFingerprint evidenceFingerprint operationId originalHash digest journalFingerprint epoch nonce head signers validUntil');
  for(const k of ['sourceSessionId','bindingFingerprint','evidenceFingerprint','journalFingerprint'])hex(c[k],64);
  assert(/^[1-9][0-9]*$/.test(c.operationId)&&BigInt(c.operationId)<=10000n);word(c.originalHash);word(c.digest);uint(c.epoch);uint(c.nonce);uint(c.validUntil);
  exact(c.head,'number hash stateRoot timestamp');uint(c.head.number);uint(c.head.timestamp);word(c.head.hash);word(c.head.stateRoot);
  assert(Array.isArray(c.signers)&&c.signers.length===2&&c.signers[0].slot===0&&c.signers[1].slot===2);
  for(const s of c.signers){exact(s,'slot revision stateFingerprint witnessFingerprint checkpoint');uint(s.revision);hex(s.stateFingerprint,64);hex(s.witnessFingerprint,64);exact(s.checkpoint,'number hash');uint(s.checkpoint.number);word(s.checkpoint.hash);}
  return c;
}
function timestamp(now){assert(Number.isSafeInteger(now)&&now>=0);return now;}
function freshness(c,now,action){timestamp(now);assert(BigInt(now)>=uint(c.head.timestamp)&&BigInt(now)-uint(c.head.timestamp)<=120n,'stale/future evidence');if(action==='review_exact_retry')assert(uint(c.validUntil)>=BigInt(now)+30n,'retry window margin');}
function syncDir(dir){const fd=fs.openSync(dir,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function exclusiveFile(file,value,limit){const b=bytes(value);assert(b.length<=limit,'file capacity');const fd=fs.openSync(file,'wx',0o600);try{fs.writeFileSync(fd,b);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}syncDir(path.dirname(file));}
function getJson(file,limit){return JSON.parse(F.read(file,limit));}
function exists(file){try{fs.lstatSync(file);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
function validatePlan(p,meta,operationId){
  exact(p,'id nonce action context serviceInstance createdAt expiresAt executable');hex(p.id,64);hex(p.nonce,32);hex(p.serviceInstance,32);assert.equal(p.executable,false);assert(['review_exact_retry','review_revocation'].includes(p.action));
  context(p.context);assert.equal(p.context.sourceSessionId,meta.sourceSessionId);assert.equal(operationId,p.context.operationId);timestamp(p.createdAt);timestamp(p.expiresAt);assert(p.expiresAt>p.createdAt&&p.expiresAt-p.createdAt<=120);
  const {id,...body}=p;assert.equal(id,hash(body),'plan digest mismatch');
}
function validateAttempt(a,p){
  exact(a,'planId consumedAt outcome execution');assert.equal(a.planId,p.id);timestamp(a.consumedAt);assert(a.consumedAt>=p.createdAt&&a.consumedAt<p.expiresAt);assert.equal(a.outcome,'consumed_without_execution');assert.equal(a.execution,'disconnected');
}
function validateRecord(r,meta){
  exact(r,'schema storeId operationId generation previousHash plan status attempt attempts');assert.equal(r.schema,'Phil.PQ18.PlanRecord.v2');assert.equal(r.storeId,meta.storeId);uint(r.generation);assert(BigInt(r.generation)>0n);if(r.previousHash!==null)hex(r.previousHash,64);
  validatePlan(r.plan,meta,r.operationId);
  assert(Array.isArray(r.attempts)&&r.attempts.length<=MAX_ATTEMPTS,'attempt capacity');const ids=new Set();
  for(const entry of r.attempts){exact(entry,'plan attempt');validatePlan(entry.plan,meta,r.operationId);validateAttempt(entry.attempt,entry.plan);assert(!ids.has(entry.plan.id),'duplicate attempt');ids.add(entry.plan.id);}
  assert(['ready','consumed'].includes(r.status));
  if(r.status==='ready'){assert.equal(r.attempt,null);assert(!ids.has(r.plan.id),'ready plan already attempted');}
  else{validateAttempt(r.attempt,r.plan);assert.deepEqual(r.attempts.at(-1),{plan:r.plan,attempt:r.attempt},'current attempt missing from history');}
  assert(bytes(r).length<=MAX_RECORD);return r;
}
function transition(old,next,meta){
  validateRecord(next,meta);
  if(old===null){assert.equal(next.generation,'1');assert.equal(next.previousHash,null);assert.equal(next.status,'ready');assert.deepEqual(next.attempts,[]);return;}
  validateRecord(old,meta);assert.equal(next.operationId,old.operationId);assert.equal(next.previousHash,hash(old));assert.equal(BigInt(next.generation),BigInt(old.generation)+1n);
  assert.deepEqual(next.attempts.slice(0,old.attempts.length),old.attempts,'attempt history prefix changed');
  if(next.status==='ready'){assert.notEqual(next.plan.id,old.plan.id);assert.equal(next.attempts.length,old.attempts.length,'prepare changed history length');}
  else{assert.equal(old.status,'ready');assert.deepEqual(next.plan,old.plan,'consume changed plan');assert.equal(next.attempts.length,old.attempts.length+1,'consume must append exactly one attempt');}
}
function initialize(directory,sourceSessionId){
  hex(sourceSessionId,64);const parent=F.privatePath(path.dirname(directory),true);L.requirePlacement(parent);assert(!exists(directory),'new directory required');fs.mkdirSync(directory,{mode:0o700});
  const meta={schema:'Phil.PQ18.Session.v2',kind:'disconnected-plan-store',storeId:crypto.randomBytes(32).toString('hex'),sourceSessionId};
  exclusiveFile(path.join(directory,'metadata.json'),meta,4096);fs.mkdirSync(path.join(directory,'records'),{mode:0o700});
  exclusiveFile(path.join(directory,'index.json'),{schema:'Phil.PQ18.PlanIndex.v1',storeId:meta.storeId,entries:{}},MAX_INDEX);syncDir(directory);return frozen(meta);
}
function open(directory){
  const root=F.privatePath(directory,true);L.requirePlacement(root);const meta=getJson(path.join(root,'metadata.json'),4096);
  exact(meta,'schema kind storeId sourceSessionId');assert.equal(meta.schema,'Phil.PQ18.Session.v2');assert.equal(meta.kind,'disconnected-plan-store');hex(meta.storeId,64);hex(meta.sourceSessionId,64);F.privatePath(path.join(root,'records'),true);
  const guard=L.acquire(path.join(root,'recovery.guard'),'plan-store-start');let service;
  try{service=L.acquire(path.join(root,'service.lock'),'disconnected-plan-session');}finally{L.release(guard);}
  const recordPath=id=>path.join(root,'records',id+'.json'),indexPath=path.join(root,'index.json'),stagePath=path.join(root,'transaction.staging'),used=new Set();let closed=false;
  function active(){assert(!closed);L.assertHeld(service);assert.deepEqual(getJson(path.join(root,'metadata.json'),4096),meta,'store binding changed');}
  function index(){const i=getJson(indexPath,MAX_INDEX);exact(i,'schema storeId entries');assert.equal(i.schema,'Phil.PQ18.PlanIndex.v1');assert.equal(i.storeId,meta.storeId);assert(i.entries&&typeof i.entries==='object'&&!Array.isArray(i.entries));assert(Object.keys(i.entries).length<=MAX_RECORDS);for(const [id,h]of Object.entries(i.entries)){assert(/^[1-9][0-9]*$/.test(id)&&BigInt(id)<=10000n);hex(h,64);}return i;}
  function inventory(i,allowStage=false){
    const allowed=new Set(['metadata.json','index.json','records','service.lock','plan.action-lock','plan.lock','recovery-evidence',...(allowStage?['transaction.staging','index.json.staging']:[])]);
    if(exists(path.join(root,'recovery-evidence')))F.privatePath(path.join(root,'recovery-evidence'),true);
    assert(fs.readdirSync(root).every(n=>allowed.has(n)),'unknown store artifact');
    const names=F.inventory(path.join(root,'records'),MAX_RECORDS+1),expected=Object.keys(i.entries).map(id=>id+'.json').sort();
    if(!allowStage)assert.deepEqual(names,expected,'record inventory mismatch');
    assert(!exists(stagePath)||allowStage,'pending transaction requires reviewed recovery');
  }
  function readRecord(id,i){if(!Object.hasOwn(i.entries,id))return null;const b=F.read(recordPath(id),MAX_RECORD);assert.equal(F.sha(b),i.entries[id],'indexed record mismatch');return validateRecord(JSON.parse(b),meta);}
  function locked(fn){active();const a=L.acquire(path.join(root,'plan.action-lock'),'plan-action');let w;try{w=L.acquire(path.join(root,'plan.lock'),'plan-write');return fn();}finally{try{if(w)L.release(w);}finally{L.release(a);}}}
  function replaceFromStage(file,value,limit){
    const temp=file+'.staging';if(exists(temp)){assert.equal(F.sha(F.read(temp,limit)),hash(value),'staging bytes mismatch');}else exclusiveFile(temp,value,limit);
    fs.renameSync(temp,file);syncDir(path.dirname(file));
  }
  function checkStage(){
    const b=F.read(stagePath,MAX_STAGE),s=JSON.parse(b);exact(s,'schema storeId oldIndexHash operationId previousHash previousRecord nextRecord');assert.equal(s.schema,'Phil.PQ18.PlanTransaction.v2');assert.equal(s.storeId,meta.storeId);hex(s.oldIndexHash,64);if(s.previousHash!==null)hex(s.previousHash,64);
    assert.equal(s.previousRecord===null?null:hash(s.previousRecord),s.previousHash,'prior record evidence mismatch');
    transition(s.previousRecord,s.nextRecord,meta);
    const r=validateRecord(s.nextRecord,meta);assert.equal(s.operationId,r.operationId);assert.equal(s.previousHash,r.previousHash);
    const i=index(),nextHash=hash(r),current=i.entries[s.operationId]??null;
    assert(current===s.previousHash||current===nextHash,'index changed since staging');
    const before=structuredClone(i);if(s.previousHash===null)delete before.entries[s.operationId];else before.entries[s.operationId]=s.previousHash;
    assert.equal(hash(before),s.oldIndexHash,'unrelated index change');
    const next=structuredClone(before);next.entries[s.operationId]=nextHash;assert(Object.keys(next.entries).length<=MAX_RECORDS);assert(bytes(next).length<=MAX_INDEX);
    const file=recordPath(s.operationId),disk=exists(file)?F.sha(F.read(file,MAX_RECORD)):null;
    assert(disk===s.previousHash||disk===nextHash,'record changed since staging');
    if(current===nextHash)assert.equal(disk,nextHash,'index ahead of record');
    const names=F.inventory(path.join(root,'records'),MAX_RECORDS+1),expected=Object.keys(before.entries).map(id=>id+'.json');if(!expected.includes(s.operationId+'.json')&&disk!==null)expected.push(s.operationId+'.json');if(exists(file+'.staging'))expected.push(s.operationId+'.json.staging');assert.deepEqual(names,[...expected].sort());
    if(exists(file+'.staging'))assert.equal(F.sha(F.read(file+'.staging',MAX_RECORD)),nextHash);
    if(exists(indexPath+'.staging'))assert.equal(F.sha(F.read(indexPath+'.staging',MAX_INDEX)),hash(next));
    inventory(i,true);return {s,r,next,hash:F.sha(b)};
  }
  function finish(t){replaceFromStage(recordPath(t.s.operationId),t.r,MAX_RECORD);hook('afterRecord');replaceFromStage(indexPath,t.next,MAX_INDEX);hook('afterIndex');fs.unlinkSync(stagePath);syncDir(root);}
  function commit(old,next,i){
    transition(old,next,meta);const ni=structuredClone(i);ni.entries[next.operationId]=hash(next);assert(Object.keys(ni.entries).length<=MAX_RECORDS&&bytes(ni).length<=MAX_INDEX,'index capacity');
    const s={schema:'Phil.PQ18.PlanTransaction.v2',storeId:meta.storeId,oldIndexHash:hash(i),operationId:next.operationId,previousHash:old?hash(old):null,previousRecord:old,nextRecord:next};assert(bytes(s).length<=MAX_STAGE,'transaction capacity');
    exclusiveFile(stagePath,s,MAX_STAGE);hook('afterStage');finish(checkStage());
  }
  const api={
    metadata:()=>frozen(structuredClone(meta)),
    read:id=>locked(()=>{const i=index();inventory(i);return frozen(structuredClone(readRecord(id,i)));}),
    prepare:({action,context:ctx,now,replacePlanId=null,ttlSeconds=120})=>locked(()=>{
      ctx=context(structuredClone(ctx));assert.equal(ctx.sourceSessionId,meta.sourceSessionId);assert(['review_exact_retry','review_revocation'].includes(action));freshness(ctx,now,action);assert(Number.isSafeInteger(ttlSeconds)&&ttlSeconds>=1&&ttlSeconds<=120);
      const i=index();inventory(i);const old=readRecord(ctx.operationId,i);assert.equal(replacePlanId,old?.plan.id??null,'explicit replacement identity required');
      assert((old?.attempts.length??0)<MAX_ATTEMPTS,'attempt capacity; earlier evidence retained');
      const body={nonce:crypto.randomBytes(16).toString('hex'),action,context:ctx,serviceInstance:service.instance,createdAt:now,expiresAt:now+ttlSeconds,executable:false};
      const r={schema:'Phil.PQ18.PlanRecord.v2',storeId:meta.storeId,operationId:ctx.operationId,generation:old?(BigInt(old.generation)+1n).toString():'1',previousHash:old?hash(old):null,plan:{id:hash(body),...body},status:'ready',attempt:null,attempts:old?structuredClone(old.attempts):[]};
      // Reserve enough record space for this plan's eventual no-execution attempt.
      const reserved={plan:r.plan,attempt:{planId:r.plan.id,consumedAt:Number.MAX_SAFE_INTEGER,outcome:'consumed_without_execution',execution:'disconnected'}};
      assert(bytes({...r,attempt:reserved.attempt,attempts:[...r.attempts,reserved]}).length+256<=MAX_RECORD,'attempt byte capacity');
      commit(old,r,i);return frozen(structuredClone(r));
    }),
    consume:({operationId,planId,confirmation,currentContext,now})=>locked(()=>{
      const ctx=context(structuredClone(currentContext)),i=index();inventory(i);const old=readRecord(operationId,i);assert(old&&old.status==='ready','plan absent or already consumed');
      assert.equal(planId,old.plan.id);assert.equal(confirmation,'CONSUME-NO-EXECUTION '+planId);assert.equal(old.plan.serviceInstance,service.instance,'plan belongs to a previous session');
      assert(!used.has(planId),'plan already attempted in this session');
      assert.deepEqual(ctx,old.plan.context,'fresh context differs');assert(now>=old.plan.createdAt&&now<old.plan.expiresAt,'plan expired');freshness(ctx,now,old.plan.action);
      const r={...old,generation:(BigInt(old.generation)+1n).toString(),previousHash:hash(old),status:'consumed',attempt:{planId,consumedAt:now,outcome:'consumed_without_execution',execution:'disconnected'}};
      r.attempts=[...old.attempts,{plan:structuredClone(old.plan),attempt:structuredClone(r.attempt)}];
      used.add(planId);commit(old,r,i);return frozen({planId,status:'consumed',executable:false,outcome:'consumed_without_execution'});
    }),
    reviewRecovery:()=>locked(()=>{const t=checkStage();return frozen({transactionHash:t.hash,operationId:t.r.operationId,resultingStatus:t.r.status,requiresNewReview:true,executable:false});}),
    recover:({transactionHash,confirmation})=>locked(()=>{const t=checkStage();assert.equal(t.hash,transactionHash);assert.equal(confirmation,'RECOVER-NO-EXECUTION '+transactionHash);if(t.r.status==='consumed')used.add(t.r.plan.id);finish(t);return frozen({status:'recovered',executable:false,operationId:t.r.operationId});}),
    close:()=>{active();L.release(service);closed=true;}
  };
  try{index();}catch(err){L.release(service);closed=true;throw err;}return Object.freeze(api);
}
module.exports={initialize,open,limits:Object.freeze({MAX_RECORD,MAX_STAGE,MAX_INDEX,MAX_RECORDS,MAX_ATTEMPTS}),_test:{hooks,transition}};
