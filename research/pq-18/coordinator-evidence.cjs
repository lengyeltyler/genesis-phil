'use strict';
// Offline snapshot inspection only. Caller supplies trusted public binding/passwords.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const L=require('../pq-17/lock.cjs'),D=require('../pq-16/storage.cjs'),E=require('./evidence-encoding.cjs');
const F=require('./evidence-files.cjs'),{withSignerQueries}=require('./signer-intent.cjs'),J=require('./journal-check.cjs');
const {uint,word,freeze}=require('./proofs.cjs');
const Authority=require('./plan-authority.cjs'),Sealed=require('./sealed-journal-store.cjs'),Registration=require('./journal-registration.cjs');
const Snapshot=require('./snapshot-classifier.cjs');
const MAX=10000,MAX_MATCHES=64;
const knownStates=new Set(['prepared','reviewed','partially_signed','signed','submission_unknown','submitted','confirmed_local','confirmed_failed_local','reverted_local','reorged']);
async function inspectEvidence({directory,password,binding,epoch=null,nonce=null,operationId=null,authority=null,signerPasswords,maxRecords=MAX}){
  const held=[];let result,snapshotState=null,artifactReason=null;
  try{
    if(operationId===null){uint(epoch);uint(nonce);}else assert(typeof operationId==='string'&&/^[1-9][0-9]*$/.test(operationId)&&BigInt(operationId)<=10000n);assert(Number.isSafeInteger(maxRecords)&&maxRecords>=0&&maxRecords<=MAX);assert(typeof password==='string'&&password.length>=16&&password.length<=1024);
    authority=structuredClone(authority);if(authority!==null){assert(authority&&typeof authority==='object'&&!Array.isArray(authority));assert.deepEqual(Object.keys(authority).sort(),['storeDirectory','storeId']);}binding=structuredClone(binding);signerPasswords=structuredClone(signerPasswords);assert.equal(binding.schema,'Phil.PQ16.Session.v1');assert(/^[0-9a-f]{64}$/.test(binding.sessionId));
    assert(binding.keys.length===3&&new Set(binding.keys).size===3);binding.keys.forEach(word);
    assert.equal(binding.trusted.chainId,'31337');assert.equal(binding.trusted.account,binding.enrollment.account);assert.equal(binding.trusted.accountCodehash,binding.enrollment.accountCodehash);word(binding.enrollment.profile);
    const root=F.privatePath(directory,true);L.requirePlacement(root);
    // No stale-lock clearance. Holding both prevents service startup and offline recovery.
    held.push(L.acquire(path.join(root,'recovery.guard'),'read-only-coordinator-evidence'));
    held.push(L.acquire(path.join(root,'service.lock'),'read-only-coordinator-evidence'));
    const refuseExportState=()=>{
      const allowed=new Set([Authority.FILE,Registration.REGISTRY,Registration.SNAPSHOTS]),dir=fs.opendirSync(root);let count=0;
      try{for(let entry;(entry=dir.readSync())!==null;){assert(++count<=MAX+32,'source root inventory capacity');const name=entry.name;
        if(name.toLowerCase().startsWith('pq18-')&&!allowed.has(name)){artifactReason=name==='pq18-export-state'?'export_state_present':'unknown_pq18_artifact';throw Error('reserved source artifact');}
      }}finally{dir.closeSync();}
    };
    refuseExportState();
    const fingerprints=new Map(),read=(rel,max=4*1024*1024)=>{const b=F.read(path.join(root,rel),max);fingerprints.set(rel,{hash:F.sha(b),max});return JSON.parse(b);};
    assert.deepEqual(read('metadata.json'),binding);let registeredAuthority=null;
    if(authority!==null||fs.existsSync(path.join(root,Authority.FILE))){const marker=read(Authority.FILE,4096);registeredAuthority=Authority.validate(marker,{...(authority??{storeDirectory:marker.storeDirectory,storeId:marker.storeId}),directory:root,binding});}
    const index=D.unseal(read('operations-index.json'),password);assert.equal(index.schema,'Phil.PQ16.OperationIndex.v1');assert.equal(index.sessionId,binding.sessionId);assert(Number.isSafeInteger(index.count)&&index.count>=0&&index.count<=MAX);
    const od=path.join(root,'operations'),jd=path.join(root,'journal'),names=F.inventory(od,MAX),journals=F.inventory(jd,MAX),journalNames=new Set(journals);
    const rd=path.join(root,Registration.REGISTRY),sd=path.join(root,Registration.SNAPSHOTS);
    const registered=fs.existsSync(rd)?F.inventory(rd,MAX):[],snapshots=fs.existsSync(sd)?F.inventory(sd,MAX):[];
    assert(snapshots.every(n=>registered.includes(n)),'unregistered journal snapshot');assert(registered.every(n=>/^[1-9][0-9]*\.json$/.test(n)&&journalNames.has(n)),'unmatched registered journal');
    if(registered.length)assert(registeredAuthority,'journal registry needs source authority');
    assert(names.every(n=>/^[1-9][0-9]*\.json$/.test(n)),'operation staging/unknown file requires review');assert(journals.every(n=>/^[1-9][0-9]*\.json$/.test(n)),'journal lock/staging/unknown file requires review');
    assert(names.length<=maxRecords&&journals.length<=maxRecords,'scan budget exceeded');assert(names.length>=index.count,'missing indexed operations');
    names.sort((a,b)=>Number(a.slice(0,-5))-Number(b.slice(0,-5)));names.forEach((n,i)=>assert.equal(n,String(i+1)+'.json'));
    if(operationId!==null){
      assert(names.includes(operationId+'.json'),'selected operation missing');
      const scoped=D.unseal(read('operations/'+operationId+'.json',256*1024),password).operation;
      if(epoch!==null)assert.equal(epoch,scoped.request.epoch);if(nonce!==null)assert.equal(nonce,scoped.request.nonce);
      epoch=scoped.request.epoch;nonce=scoped.request.nonce;uint(epoch);uint(nonce);
    }
    const queries=[0,2].map(slot=>({slot,epoch,nonce,publicKey:binding.keys[slot],enrollment:binding.enrollment,password:signerPasswords[slot],paths:{state:path.join(root,'signers/state',slot+'.json'),witness:path.join(root,'signers/witness',slot+'.json')}}));
    result=await withSignerQueries(queries,async signers=>{
      const sealedChecks=[];let cancellation=false,selected=null;const matches=[],seenJournals=new Set(),attempts=[];const env={chain:31337,account:binding.enrollment.account,profile:binding.enrollment.profile,keys:binding.keys,tokenCodehash:binding.enrollment.tokenCodehash};
      for(const file of names){
        const record=D.unseal(read('operations/'+file,256*1024),password);assert.equal(record.schema,'Phil.PQ16.Operation.v1');assert.equal(record.sessionId,binding.sessionId);assert.deepEqual(record.enrollment,binding.enrollment);
        const op=record.operation;assert.equal(op.id,file.slice(0,-5));assert(['transfer','revoke'].includes(op.kind));assert(knownStates.has(op.state));uint(op.request.epoch);uint(op.request.nonce);
        const digest=(op.kind==='revoke'?E.revoke:E.transfer)(env,op.request).digest;if(op.digest)assert.equal(op.digest,digest);else assert.equal(op.state,'prepared');
        const relevant=op.request.epoch===epoch&&op.request.nonce===nonce;
        if(relevant){assert(matches.length<MAX_MATCHES,'matching intent budget exceeded');if(op.kind==='revoke')cancellation=true;matches.push({id:op.id,kind:op.kind,state:op.state,digest});}
        const hasJournal=journalNames.has(file);if(op.hash)assert(hasJournal,'missing journal');
        if(hasJournal){
          const h=L.acquire(path.join(jd,file+'.action-lock'),'read-only-journal-evidence');
          try{
            const disk=read('journal/'+file,2*1024*1024);assert.equal(disk.schema,'Phil.PQ11.SubmissionJournal.v1','legacy journal directory cannot contain new formats');
            J.validateLegacy(disk,binding.trusted);let material=disk,journalFingerprint=fingerprints.get('journal/'+file).hash;
            if(registered.includes(file)){
              const registration=read(Registration.REGISTRY+'/'+file,4096),directory=Registration.validate(registration,{root,binding,authority:registeredAuthority,operationId:op.id});
              const options={directory,password,storeId:registration.storeId,scope:{sourceSessionId:binding.sessionId,authorityStoreId:registeredAuthority.storeId,operationId:op.id,binding:binding.trusted}};
              const store=Sealed.open(options);let current;try{current=store.snapshot();}finally{store.close();}
              let exported=null;
              if(snapshots.includes(file)){try{exported=read(Registration.SNAPSHOTS+'/'+file,Sealed.limits.MAX_RECORD);assert(exported!==null,'null snapshot');}catch{snapshotState='foreign_or_invalid';throw Error('snapshot unreadable');}}
              const classification=Snapshot.classify({snapshot:exported,current:current.envelope,password,scope:options.scope,storeId:options.storeId});
              if(classification.state!=='current'){snapshotState=classification.state;throw Error('snapshot not current');}
              assert.equal(current.record.journal.hash,disk.hash,'registered original transaction differs from legacy journal');material=current.record.journal;
              sealedChecks.push({options,fingerprint:current.fingerprint});journalFingerprint=F.sha(Buffer.from(JSON.stringify({legacy:journalFingerprint,current:current.fingerprint,registration:fingerprints.get(Registration.REGISTRY+'/'+file).hash,snapshot:fingerprints.get(Registration.SNAPSHOTS+'/'+file).hash})));
            }
            const j=J.validate(material,binding.trusted);assert.deepEqual(j.request,op.request);assert.equal(j.digest,digest);assert.equal(j.method,op.kind==='revoke'?'revokeSpend':'transfer');if(op.hash)assert.equal(j.hash,op.hash);
            if(op.id===operationId){
              assert(relevant,'selected operation scope changed');
              const tx=E.e.Transaction.from(j.raw),decoded=new E.e.Interface(binding.trusted.abi).decodeFunctionData(j.method,j.data),signingSlots=Array.from(decoded[1],Number);
              assert(signingSlots.length===2&&new Set(signingSlots).size===2&&signingSlots.every(s=>[0,1,2].includes(s)));
              let previousInclusion=null;
              if(j.schema==='Phil.PQ18.ObservationJournal.v1'){
                if(j.lastInclusion)previousInclusion={number:j.lastInclusion.number,hash:j.lastInclusion.hash};
              }else if(j.receipt!==null){assert(j.observed&&j.receipt);word(j.receipt.blockHash);assert(/^0x[0-9a-f]+$/i.test(j.receipt.blockNumber));previousInclusion={number:BigInt(j.receipt.blockNumber).toString(),hash:j.receipt.blockHash};uint(previousInclusion.number);}
              // Legacy receipts are not transaction-bound; do not upgrade them
              // into retained verified inclusion. Post-observation state alone
              // also requires evidence, regardless of the mutable observed flag.
              const post=['confirmed_local','confirmed_failed_local','reverted_local','reorged','observation_uncertain'].includes(j.state);
              const missingPreviousInclusion=j.schema!=='Phil.PQ18.ObservationJournal.v1'?(j.observed||post||j.receipt!==null):((j.observed||post)&&!previousInclusion);
              selected={id:op.id,method:j.method,request:structuredClone(op.request),digest,configuration:E.config(binding.enrollment.profile,binding.keys),signingSlots,
                journalFingerprint,previousInclusion,missingPreviousInclusion,
                observation:{hash:j.hash,digest,relay:binding.trusted.relay,relayNonce:String(tx.nonce),data:j.data,method:j.method,request:structuredClone(op.request)}};
            }
            seenJournals.add(file);if(relevant){const tx=E.e.Transaction.from(j.raw);attempts.push({id:op.id,hash:j.hash,journalFingerprint,relayNonce:String(tx.nonce),state:j.state});}
          }finally{L.release(h);}
        }else assert(!['submission_unknown','submitted','confirmed_local','confirmed_failed_local','reverted_local','reorged'].includes(op.state),'submission state without journal');
      }
      assert.equal(seenJournals.size,journals.length,'unmatched journal');
      assert.deepEqual(F.inventory(od,MAX),[...names].sort());assert.deepEqual(F.inventory(jd,MAX),journals);
      assert.deepEqual(fs.existsSync(rd)?F.inventory(rd,MAX):[],registered);assert.deepEqual(fs.existsSync(sd)?F.inventory(sd,MAX):[],snapshots);
      for(const check of sealedChecks){const store=Sealed.open(check.options);try{assert.equal(store.snapshot().fingerprint,check.fingerprint,'authoritative journal changed during scan');}finally{store.close();}}
      refuseExportState();
      for(const [rel,v]of fingerprints)assert.equal(F.sha(F.read(path.join(root,rel),v.max)),v.hash,'evidence changed');
      attempts.sort((a,b)=>BigInt(a.relayNonce)<BigInt(b.relayNonce)?-1:BigInt(a.relayNonce)>BigInt(b.relayNonce)?1:0);
      // Query scope and signer revisions/bytes are part of the snapshot, not just coordinator files.
      const token=F.sha(Buffer.from(JSON.stringify({sessionId:binding.sessionId,epoch,nonce,operationId,files:[...fingerprints].sort(),signers})));
      return freeze({schema:'Phil.PQ18.CoordinatorEvidence.v1',status:'ok',executable:false,...(operationId===null?{}:{selected}),sessionId:binding.sessionId,epoch,nonce,coordinatorComplete:true,cancellation,signers,matches,attempts,recordsScanned:names.length,indexLag:names.length-index.count,snapshotFingerprint:token,serviceInstance:held[1].instance,limits:'Offline cooperative snapshot; no freshness/finality or rollback guarantee; no pending-pool or signature-authority conclusion.'});
    });
  }catch{result=freeze({schema:'Phil.PQ18.CoordinatorEvidence.v1',status:'unavailable',executable:false,epoch,nonce,coordinatorComplete:false,reason:artifactReason?artifactReason:snapshotState?'snapshot_'+snapshotState:'evidence_unavailable_or_inconsistent'});}
  finally{let failed=false;for(const h of held.reverse()){try{L.release(h);}catch{failed=true;}}if(failed)result=freeze({schema:'Phil.PQ18.CoordinatorEvidence.v1',status:'unavailable',executable:false,coordinatorComplete:false,reason:'lock_release_unconfirmed'});}
  return result;
}
module.exports={inspectEvidence};
