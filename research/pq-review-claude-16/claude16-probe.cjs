'use strict';
// Claude review 16 independent probe for 324d763. Disposable copy only. Separate from the review-15 probe.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const B=require('./exact-bytes.cjs'),C=require('./journal-v3-codec.cjs'),E=require('./journal-v3-envelope.cjs'),S=require('./journal-v3-stage.cjs'),D=require('../pq-16/storage.cjs');
const {canonical}=require('./signer-codec.cjs'),{create}=require('./assembler-fixtures.cjs'),{collect}=require('./observe.cjs');
const out={};const note=(k,v)=>{out[k]=v;console.log(k,JSON.stringify(v));};
const refuses=fn=>{try{fn();return 'accepted';}catch(e){return 'refused:'+String(e.message).slice(0,40);}};
(async()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'claude16-'));try{
 const f=await create(root),{password,journal,source}=f;
 const scope={sourceSessionId:f.binding.sessionId,authorityStoreId:'d'.repeat(64),operationId:'1',binding:f.binding.trusted};
 const ctx={password,scope,storeId:crypto.randomBytes(32).toString('hex')};
 const other={...ctx,storeId:crypto.randomBytes(32).toString('hex')};
 const trusted={...scope.binding,enrollment:f.binding.enrollment};
 const operation={hash:journal.hash,digest:journal.digest,relay:trusted.relay,relayNonce:'4',data:journal.data,method:'transfer',request:journal.request};
 Object.assign(source.operation,operation);
 const r1=C.begin(ctx,journal).bytes;source.include(1);
 const r2=C.advance(r1,ctx,{trusted,observation:await collect({rpc:source.rpc,trusted,operation,signerCheckpoints:source.signerCheckpoints,previousInclusion:null,now:'1000'})}).bytes;
 // 1. Hand-built AAD decrypts; PQ-16 AAD and wrong type do not.
 const env=JSON.parse(r1).encrypted,key=crypto.scryptSync(password,Buffer.from(env.salt,'hex'),32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
 const tryAad=aad=>{try{const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(env.iv,'hex'));d.setAAD(Buffer.from(aad));d.setAuthTag(Buffer.from(env.tag,'hex'));d.update(Buffer.from(env.ciphertext,'hex'));d.final();return 'ok';}catch{return 'fail';}};
 const sh=crypto.createHash('sha256').update(canonical(scope)).digest('hex');
 note('aad_by_hand',{exact:tryAad(`["Phil.PQ18.Encrypted.v3","Phil.PQ18.SealedJournal.v3","${sh}","${ctx.storeId}"]`),
  pq16Domain:tryAad('Phil.PQ16.EncryptedRecord.v1'),stageType:tryAad(`["Phil.PQ18.Encrypted.v3","Phil.PQ18.SealedJournalStage.v3","${sh}","${ctx.storeId}"]`),
  spacedJson:tryAad(`["Phil.PQ18.Encrypted.v3", "Phil.PQ18.SealedJournal.v3", "${sh}", "${ctx.storeId}"]`)});
 // 2. Strict hex edges (all must refuse before key derivation).
 const mut=(k,v)=>Buffer.from(JSON.stringify({schema:E.RECORD,encrypted:{...env,[k]:v}}));
 note('hex_edges',{upperTag:refuses(()=>E.unseal(E.RECORD,mut('tag',env.tag.toUpperCase()),ctx)),
  shortIv:refuses(()=>E.unseal(E.RECORD,mut('iv',env.iv.slice(2)),ctx)),
  oddCiphertext:refuses(()=>E.unseal(E.RECORD,mut('ciphertext',env.ciphertext.slice(1)),ctx)),
  emptyCiphertext:refuses(()=>E.unseal(E.RECORD,mut('ciphertext',''),ctx)),
  nonHex:refuses(()=>E.unseal(E.RECORD,mut('salt','g'+env.salt.slice(1)),ctx)),
  numberValue:refuses(()=>E.unseal(E.RECORD,Buffer.from(JSON.stringify({schema:E.RECORD,encrypted:{...env,salt:1}})),ctx))});
 // 3. Stage bound to store; foreign store record inside a correctly sealed stage; identical before/after.
 const stage=S.build(r1,r2,ctx);
 const foreignR2=C.begin(other,journal).bytes;
 note('stage_binding',{
  decodeUnderOtherStore:refuses(()=>S.decode(stage,r1,other)),
  foreignAfterInsideOwnStage:refuses(()=>S.decode(E.seal(E.STAGE,{before:B.encode(r1),after:B.encode(foreignR2)},ctx),r1,ctx)),
  sameBeforeAfter:refuses(()=>S.decode(E.seal(E.STAGE,{before:B.encode(r1),after:B.encode(r1)},ctx),r1,ctx)),
  reversed:refuses(()=>S.decode(E.seal(E.STAGE,{before:B.encode(r2),after:B.encode(r1)},ctx),r2,ctx)),
  genuine:refuses(()=>S.decode(stage,r1,ctx))});
 // 4. KDF count per stage decode (wrap scrypt in this process only).
 let n=0;const orig=crypto.scryptSync;crypto.scryptSync=(...a)=>{n++;return orig(...a);};
 S.decode(stage,r1,ctx);const decodeKdf=n;n=0;S.build(r1,r2,ctx);const buildKdf=n;crypto.scryptSync=orig;
 note('kdf_per_stage',{decode:decodeKdf,build:buildKdf});
 // 5. Legacy D.unseal of a v3 inner object relabeled to PQ-16 schema.
 note('pq16_reader_on_v3',refuses(()=>D.unseal({...env,schema:'Phil.PQ16.EncryptedRecord.v1'},password)));
 fs.writeFileSync(path.join(os.homedir(),'rv16','claude16-probe.json'),JSON.stringify(out,null,2));
}finally{fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
