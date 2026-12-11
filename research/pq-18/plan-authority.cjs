'use strict';
// Explicit, disconnected source/store registration. No keys, signing or network.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const F=require('./evidence-files.cjs'),L=require('../pq-17/lock.cjs'),P=require('./plan-store.cjs');
const FILE='pq18-plan-authority.json';
function sync(dir){const fd=fs.openSync(dir,'r');try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
function expected({directory,binding,storeDirectory,storeId}){
 const source=F.privatePath(directory,true),store=F.privatePath(storeDirectory,true);L.requirePlacement(source);L.requirePlacement(store);
 assert(source!==store&&!store.startsWith(source+path.sep)&&!source.startsWith(store+path.sep),'separate source and store directories required');
 assert(/^[0-9a-f]{64}$/.test(binding.sessionId)&&/^[0-9a-f]{64}$/.test(storeId));
 return {schema:'Phil.PQ18.PlanAuthority.v1',sourceSessionId:binding.sessionId,sourceDirectory:source,storeDirectory:store,storeId};
}
function validate(marker,options){const want=expected(options);assert.deepEqual(marker,want,'plan authority mismatch');return Object.freeze(want);}
function guarded(options,fn,purpose='read-only-coordinator-evidence'){const root=F.privatePath(options.directory,true);L.requirePlacement(root);const guard=L.acquire(path.join(root,'recovery.guard'),purpose);let service;
 try{service=L.acquire(path.join(root,'service.lock'),purpose);assert.deepEqual(JSON.parse(F.read(path.join(root,'metadata.json'),4*1024*1024)),options.binding);return fn(root);}finally{try{if(service)L.release(service);}finally{L.release(guard);}}}
function check(options){return guarded(options,root=>validate(JSON.parse(F.read(path.join(root,FILE),4096)),options));}
function register({directory,binding,storeDirectory}){
 binding=structuredClone(binding);const store=P.open(storeDirectory);
 try{const meta=store.metadata();assert.equal(meta.sourceSessionId,binding.sessionId);const options={directory,binding,storeDirectory,storeId:meta.storeId};
  return guarded(options,root=>{const marker=expected(options),file=path.join(root,FILE),bytes=Buffer.from(JSON.stringify(marker)+'\n');
   // Exclusive create never adopts/replaces existing or torn markers. A failed
   // write remains evidence and blocks later registration; no automatic repair.
   assert(bytes.length<=4096,'authority marker capacity');const fd=fs.openSync(file,'wx',0o600);try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}sync(root);
   return Object.freeze({...marker,executable:false});},'pq18-plan-registration');
 }finally{store.close();}
}
module.exports={FILE,register,check,validate};
