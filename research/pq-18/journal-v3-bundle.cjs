'use strict';
// Single-operation simulation only. No filesystem, real locks or recovery actions.
const {createHash,randomBytes} = require('node:crypto');
const {isDeepStrictEqual: same, types} = require('node:util');
const {canonical} = require('./signer-codec.cjs');
const B = require('./exact-bytes.cjs');
const {layout,locks} = require('./journal-v3-layout.cjs');
const C = require('./journal-v3-codec.cjs');
const S = require('./journal-v3-stage.cjs');

const SCHEMA = 'Phil.PQ18.ReviewBundle.v2';
const byteLength = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype),'byteLength').get;
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const hashJSON = value => sha(Buffer.from(canonical(value)));
const hex = s => typeof s === 'string' && /^[0-9a-f]{64}$/.test(s);
class Refusal extends Error {}
function need(ok,reason) { if (!ok) throw new Refusal(reason); }
function fields(o,names,reason) {
  need(o && typeof o === 'object' && !types.isProxy(o) && Object.getPrototypeOf(o) === Object.prototype,reason);
  need(Reflect.ownKeys(o).length === names.length && names.every(k=>{
    const d=Object.getOwnPropertyDescriptor(o,k);
    return d?.enumerable && Object.hasOwn(d,'value');
  }),reason);
}

// Apply the stricter input contract only at this new schema boundary, before
// calling the existing scope fingerprint or authenticated envelope codecs.
function plainScope(scope) {
  const seen = new Set();
  let remaining = B.MAX_BYTES;
  function visit(x,depth) {
    need(depth <= 64 && --remaining >= 0,'scope');
    if (x === null || typeof x === 'boolean') return;
    if (typeof x === 'string') {
      remaining -= Buffer.byteLength(x);
      need(remaining >= 0 && x.isWellFormed(),'scope');
      return;
    }
    if (typeof x === 'number') {
      need(Number.isFinite(x) && !Object.is(x,-0),'scope');
      return;
    }
    need(typeof x === 'object' && !types.isProxy(x) && !seen.has(x),'scope');
    seen.add(x);
    const array=Array.isArray(x);
    need(Object.getPrototypeOf(x) === (array ? Array.prototype : Object.prototype),'scope');
    const keys=Reflect.ownKeys(x);
    if (array) need(keys.length === x.length+1 && keys.at(-1)==='length','scope');
    for (let i=0;i<keys.length;i++) {
      const key=keys[i];
      if (array && key==='length') continue;
      need(typeof key==='string' && key.isWellFormed() && (!array || key===String(i)),'scope');
      remaining -= Buffer.byteLength(key);
      const d=Object.getOwnPropertyDescriptor(x,key);
      need(d.enumerable && Object.hasOwn(d,'value'),'scope');
      visit(d.value,depth+1);
    }
    seen.delete(x);
  }
  visit(scope,0);
  need(Buffer.byteLength(canonical(scope))<=B.MAX_BYTES,'scope');
}

function inventory(rows,op) {
  const {registry,exported,limits,optional}=layout(op);
  need(Array.isArray(rows) && !types.isProxy(rows) && rows.length===limits.size,'inventory');
  const files = new Map(), entries=[];
  for (let i=0;i<rows.length;i++) {
    const row=Object.getOwnPropertyDescriptor(rows,String(i))?.value;
    fields(row,['name','type','value'],'inventory');
    const {name,type,value}=row;
    need(limits.has(name) && !files.has(name),'inventory');
    if (type==='error') {
      need(value==='ENOENT' && optional.has(name),'unavailable');
      files.set(name,null);
      entries.push({name,type:'absent',size:0,digest:null});
      continue;
    }
    need(type==='regular','file_type');
    need(Buffer.isBuffer(value) && types.isUint8Array(value),'unavailable');
    const size=byteLength.call(value);
    need(size<=limits.get(name),'unavailable');
    const bytes=Buffer.alloc(size);
    bytes.set(value);
    files.set(name,bytes);
    entries.push({name,type,size:bytes.length,digest:sha(bytes)});
  }
  entries.sort((a,b)=>a.name<b.name ? -1 : a.name>b.name ? 1 : 0);
  return {files,entries:Object.freeze(entries.map(e=>Object.freeze(e))),registry,exported};
}

function parse(bytes) {
  try {
    const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
    const value=JSON.parse(text);
    const compact=JSON.stringify(value);
    if (text===compact || text===compact+'\n') return value;
  } catch { /* malformed metadata */ }
  throw new Refusal('metadata_encoding');
}
function checkOwners(files) {
  let holder;
  const instances=new Set();
  for (const name of locks) {
    const owner=parse(files.get(name));
    fields(owner,['bootId','createdAt','hostId','instance','lock','pid','pidNamespace',
      'platform','processStart','purpose','schema'],'owner');
    const {instance,lock,createdAt,...identity}=owner;
    need(owner.schema==='Phil.PQ17.LockOwner.v1' && owner.purpose==='pq18-review-model' &&
      lock===name.split('/')[1] && typeof instance==='string' && /^[0-9a-f]{32}$/.test(instance)
      && !instances.has(instance) && ['darwin','linux'].includes(owner.platform)
      && Number.isSafeInteger(owner.pid) && owner.pid>0 && typeof owner.pidNamespace==='string'
      && [createdAt,owner.hostId,owner.bootId,owner.processStart].every(s=>typeof s==='string' && s.length>0),'owner');
    instances.add(instance);
    if (holder) need(same(identity,holder),'owner');
    holder=identity;
  }
}

function capture(state,roots,generation,nonce) {
  fields(state,['context','inventory'],'observation');
  const {context}=state;
  fields(context,['scope','storeId','password'],'context');
  plainScope(context.scope);
  const scope=structuredClone(context.scope);
  fields(scope,['sourceSessionId','authorityStoreId','operationId','binding'],'scope');
  const {sourceSessionId,authorityStoreId,operationId,binding}=scope;
  const {storeId,password}=context;
  need(hex(sourceSessionId) && hex(authorityStoreId) && hex(storeId) &&
    typeof operationId==='string' && /^[1-9][0-9]{0,4}$/.test(operationId) && Number(operationId)<=10000,'context');
  const ctx={scope,storeId,password};
  const {files,entries,registry,exported}=inventory(state.inventory,operationId);
  const source=parse(files.get('source/metadata.json'));
  fields(source,['schema','sessionId','keys','enrollment','trusted'],'source');
  need(source.schema==='Phil.PQ16.Session.v1' && source.sessionId===sourceSessionId &&
    same(source.trusted,binding),'source');
  need(same(parse(files.get('source/pq18-plan-authority.json')),{
    schema:'Phil.PQ18.PlanAuthority.v1',sourceSessionId,sourceDirectory:roots.source,
    storeDirectory:roots.authority,storeId:authorityStoreId}),'authority');
  need(same(parse(files.get('authority/metadata.json')),{
    schema:'Phil.PQ18.Session.v2',kind:'disconnected-plan-store',sourceSessionId,storeId:authorityStoreId}),'authority');
  need(same(parse(files.get(registry)),{schema:'Phil.PQ18.JournalRegistration.v2',
    sourceSessionId,authorityStoreId,operationId,directory:roots.store,storeId}),'registration');
  need(same(parse(files.get('store/metadata.json')),{schema:'Phil.PQ18.ModelStore.v1',
    sourceSessionId,authorityStoreId,operationId,storeId}),'store');
  checkOwners(files);
  const current=files.get('store/record.json'), snapshot=files.get(exported);
  const evidence=S.snapshotEvidence(files.get('store/transaction.staging'),current,
    files.get('store/record.json.staging'),ctx);
  need(evidence.label!=='invalid_stage','invalid_stage');
  const classification=C.classify(current,snapshot,ctx);
  const bundle=Object.freeze({schema:SCHEMA,generation,nonce,inventory:entries,evidence,classification});
  return Object.freeze({bundle,bundleDigest:hashJSON(bundle)});
}

function stale(reason) { return Object.freeze({status:'stale',reason}); }
// Models wrapping the same in-memory source share one simulated hold.
const holds = new WeakMap();
let generation=0;
// A model-local source has one active token. Allocate generations across this
// module instance so even identical cloned inputs cannot reuse a confirmation.
function createModel(roots,state,verifyHold) {
  const guarded=arguments.length===3;
  need(arguments.length===2 || (guarded && typeof verifyHold==='function'),'arguments');
  fields(roots,['source','authority','store'],'roots');
  const paths=Object.values(roots);
  need(paths.every(p=>typeof p==='string' && p.length<=512 && /^\/[A-Za-z0-9_-]+$/.test(p))
    && new Set(paths).size===3,'roots');
  const pinned=Object.freeze({...roots});
  fields(state,['context','inventory'],'observation');
  if (!holds.has(state)) holds.set(state,{active:null});
  const hold=holds.get(state);
  function acquire() {
    need(arguments.length===0 && hold.active===null && generation<Number.MAX_SAFE_INTEGER,'hold');
    const token=++generation;
    hold.active=token;
    let lost=false, checking=false;
    function valid(phase) {
      if (!guarded) return true;
      if (lost || checking || hold.active!==token) return false;
      checking=true;
      try { if (verifyHold(phase)!==true) lost=true; }
      catch { lost=true; }
      finally { checking=false; }
      return !lost && hold.active===token;
    }
    function drop() { if (hold.active===token) hold.active=null; }
    function release() {
      if (!guarded) return drop();
      if (checking || hold.active!==token) return stale('hold_generation');
      const ok=valid('release');
      drop();
      return ok ? Object.freeze({status:'released'}) : stale('hold_lost');
    }
    let held,nonce;
    try {
      need(valid('acquire'),'hold_lost');
      nonce=randomBytes(16).toString('hex');
      held=capture(state,pinned,token,nonce);
      need(valid('acquired'),'hold_lost');
    } catch(error) {
      drop();
      throw error instanceof Refusal ? error : new Refusal('unavailable');
    }
    const confirmation='REVIEW-PQ18 '+held.bundleDigest;
    let used=false;
    function decide(answer) {
      if (checking) return stale('hold_generation');
      if (used) return stale('consumed');
      used=true;
      try {
        if (hold.active!==token) return stale('hold_generation');
        if (!valid('decide')) return stale('hold_lost');
        if (arguments.length!==1 || answer!==confirmation) return stale('confirmation');
        const fresh=capture(state,pinned,token,nonce);
        if (hold.active!==token) return stale('hold_generation');
        if (!valid('decided')) return stale('hold_lost');
        if (fresh.bundleDigest!==held.bundleDigest) {
          const previous=held.bundle.inventory;
          const changed=fresh.bundle.inventory.find((entry,i)=>!same(entry,previous[i]));
          return stale(changed ? 'changed:'+changed.name : 'bundle_changed');
        }
        const {classification,evidence}=held.bundle;
        const label=classification==='current' ? evidence.label : 'foreign_preserve';
        return Object.freeze({status:'unchanged',label});
      } catch(error) {
        return stale(error instanceof Refusal ? error.message : 'unavailable');
      } finally { if (!guarded) drop(); }
    }
    return Object.freeze({review:held,confirmation,decide,release});
  }
  return Object.freeze({acquire});
}
module.exports=Object.freeze({createModel});
