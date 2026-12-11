'use strict';
// Explicit disconnected registration only. Legacy journal bytes are never changed.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const F=require('./evidence-files.cjs'),L=require('../pq-17/lock.cjs'),A=require('./plan-authority.cjs'),S=require('./sealed-journal-store.cjs'),J=require('./journal-check.cjs');
const REGISTRY='pq18-journal-registry',SNAPSHOTS='pq18-journal-snapshots';
function validate(r,{root,binding,authority,operationId}){
 assert.deepEqual(Object.keys(r).sort(),['authorityStoreId','directory','operationId','schema','sourceSessionId','storeId']);assert.equal(r.schema,'Phil.PQ18.JournalRegistration.v2');assert(typeof r.storeId==='string'&&/^[0-9a-f]{64}$/.test(r.storeId));assert.equal(r.sourceSessionId,binding.sessionId);assert.equal(r.authorityStoreId,authority.storeId);assert.equal(r.operationId,operationId);
 const directory=F.privatePath(r.directory,true);assert.equal(directory,r.directory);L.requirePlacement(directory);assert(directory!==root&&!directory.startsWith(root+path.sep),'sealed store must be separate from legacy source');return directory;
}
function register({directory,binding,password,operationId,sealedDirectory}){
 binding=structuredClone(binding);assert(typeof operationId==='string'&&/^[1-9][0-9]*$/.test(operationId)&&BigInt(operationId)<=10000n);const root=F.privatePath(directory,true);L.requirePlacement(root);const g=L.acquire(path.join(root,'recovery.guard'),'sealed-journal-registration');let service;
 try{service=L.acquire(path.join(root,'service.lock'),'sealed-journal-registration');assert.deepEqual(JSON.parse(F.read(path.join(root,'metadata.json'),4*1024*1024)),binding);const marker=JSON.parse(F.read(path.join(root,A.FILE),4096));A.validate(marker,{directory:root,binding,storeDirectory:marker.storeDirectory,storeId:marker.storeId});
  const r={schema:'Phil.PQ18.JournalRegistration.v2',sourceSessionId:binding.sessionId,authorityStoreId:marker.storeId,operationId,directory:F.privatePath(sealedDirectory,true)};
  const scope={sourceSessionId:binding.sessionId,authorityStoreId:marker.storeId,operationId,binding:binding.trusted},store=S.open({directory:r.directory,scope,password});
  try{const current=store.snapshot();r.storeId=current.record.storeId;validate(r,{root,binding,authority:marker,operationId});const legacy=J.validateLegacy(JSON.parse(F.read(path.join(root,'journal',operationId+'.json'),2*1024*1024)),binding.trusted);assert.equal(current.record.revision,1,'register before observation');assert.equal(current.record.journal.lastInclusion,null);assert.equal(legacy.observed,false);assert.equal(legacy.receipt,null);assert(['submission_unknown','submitted'].includes(legacy.state));assert.equal(current.record.journal.hash,legacy.hash);
   for(const sub of [REGISTRY,SNAPSHOTS]){const p=path.join(root,sub);if(!fs.existsSync(p))fs.mkdirSync(p,{mode:0o700});F.privatePath(p,true);}
   assert(F.inventory(path.join(root,REGISTRY),10000).length<10000);const b=Buffer.from(JSON.stringify(r));assert(b.length<=4096);const fd=fs.openSync(path.join(root,REGISTRY,operationId+'.json'),'wx',0o600);try{fs.writeFileSync(fd,b);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}for(const d of [path.join(root,REGISTRY),root]){const f=fs.openSync(d,'r');try{fs.fsyncSync(f);}finally{fs.closeSync(f);}}
   return Object.freeze({...r,executable:false});
  }finally{store.close();}
 }finally{try{if(service)L.release(service);}finally{L.release(g);}}
}
module.exports={REGISTRY,SNAPSHOTS,register,validate};
