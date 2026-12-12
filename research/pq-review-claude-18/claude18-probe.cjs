'use strict';
// Claude review 18 independent probe for 37a22a8. Disposable copy only.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const B=require('./exact-bytes.cjs'),C=require('./journal-v3-codec.cjs'),E=require('./journal-v3-envelope.cjs'),S=require('./journal-v3-stage.cjs');
const {create}=require('./assembler-fixtures.cjs'),{collect}=require('./observe.cjs');
const out={};const note=(k,v)=>{out[k]=v;console.log(k,JSON.stringify(v));};
const h=b=>crypto.createHash('sha256').update(b).digest('hex');
(async()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'claude18-'));try{
 const f=await create(root),{password,journal,source}=f;
 const scope={sourceSessionId:f.binding.sessionId,authorityStoreId:'9'.repeat(64),operationId:'1',binding:f.binding.trusted};
 const ctx={password,scope,storeId:crypto.randomBytes(32).toString('hex')};
 const trusted={...scope.binding,enrollment:f.binding.enrollment};
 const operation={hash:journal.hash,digest:journal.digest,relay:trusted.relay,relayNonce:'4',data:journal.data,method:'transfer',request:journal.request};
 Object.assign(source.operation,operation);
 const obs=prev=>collect({rpc:source.rpc,trusted,operation,signerCheckpoints:source.signerCheckpoints,previousInclusion:prev,now:'1000'});
 const R=[null,C.begin(ctx,journal).bytes];let last=null;
 for(let i=2;i<=4;i++){let done=false;for(const t of (i%2===0?['inc','lose']:['lose','inc'])){if(t==='inc')source.include(1);else{source.tx=null;source.receipt=null;}
  const n=C.advance(R[i-1],ctx,{trusted,observation:await obs(last?{number:last.number,hash:last.hash}:null)}).bytes;if(!n.equals(R[i-1])){R.push(n);done=true;break;}}
  assert(done);last=E.unseal(E.RECORD,R[i],ctx).journal.lastInclusion;}
 const [,r1,r2,r3,r4]=R;const stage=S.build(r1,r2,ctx);
 const W=(st,cur,tmp,c=ctx)=>S.assessWithTemp(st,cur,tmp,c);
 // 1. Matrix.
 const currents={parent:r1,child:r2,later:r3,missing:null,undefinedCur:undefined,u8Parent:new Uint8Array(r1),wsParent:Buffer.concat([Buffer.from(' '),r1])};
 const temps={absent:null,child:r2,torn:r2.subarray(0,r2.length-7),other:r1,undefinedTemp:undefined,empty:Buffer.alloc(0),u8Child:new Uint8Array(r2),wsChild:Buffer.concat([r2,Buffer.from('\n')])};
 const matrix={};let typesOk=true,frozenOk=true,labelConsistent=true;
 for(const [cn,cv] of Object.entries(currents))for(const [tn,tv] of Object.entries(temps)){
  const r=W(stage,cv,tv);matrix[cn+'/'+tn]=`${r.label}|${r.currentRelation}|${r.tempRelation}`;
  typesOk&&=Object.values(r).every(v=>typeof v==='string')&&Object.keys(r).length===3;frozenOk&&=Object.isFrozen(r);
  const expectLabel=r.tempRelation==='inconsistent'?'foreign_preserve':S.assessInstall(stage,cv,ctx);
  if(r.label!==expectLabel)labelConsistent=false;}
 note('matrix',matrix);note('result_shape',{allStrings:typesOk,frozen:frozenOk,labelEqualsAssessInstallUnlessTempInconsistent:labelConsistent});
 // 2. Invalid-stage precedence.
 const fl=JSON.parse(stage);fl.encrypted.tag=(fl.encrypted.tag[0]==='0'?'1':'0')+fl.encrypted.tag.slice(1);const damaged=Buffer.from(JSON.stringify(fl));
 const prec=new Set();for(const st of [damaged,E.seal(E.STAGE,{before:B.encode(r1),after:B.encode(r3)},ctx),null])for(const cv of [r1,r2,null])for(const tv of [null,r2]){const r=W(st,cv,tv);prec.add(`${r.label}|${r.currentRelation}|${r.tempRelation}`);}
 prec.add((r=>`${r.label}|${r.currentRelation}|${r.tempRelation}`)(W(stage,r1,null,{...ctx,storeId:'1'.repeat(64)})));
 note('invalid_precedence_distinct_results',[...prec]);
 // 3. Relations: adjacent proof must use the full validator; longer gaps endpoint-only; no fallback.
 const rec=b=>E.unseal(E.RECORD,b,ctx);const R2=rec(r2),R3=rec(r3),R4=rec(r4);
 const resealAdj=E.seal(E.RECORD,{...R3,journal:R2.journal},ctx);           // rev3, correct ancestry, reseal-only
 const lostIncl=E.seal(E.RECORD,{...R3,journal:{...R3.journal}},ctx);        // re-seal of genuine r3 content (distinct bytes)
 const fakeMid=E.seal(E.RECORD,{...R4,ancestorEnvelopeHashes:[R4.ancestorEnvelopeHashes[0],R4.ancestorEnvelopeHashes[1],h(Buffer.from('fake r3'))],previousHash:h(Buffer.from('fake r3'))},ctx);
 const rel=cur=>W(stage,cur,null).currentRelation;
 note('relations',{genuineAdjacent_r3:rel(r3),genuineGap2_r4:rel(r4),resealOnlyAdjacent:rel(resealAdj),resealedR3Bytes:rel(lostIncl),
  gap2WithFakeIntermediate:rel(fakeMid),olderGap_r1_vs_stage34:S.assessWithTemp(S.build(r3,r4,ctx),r1,null,ctx).currentRelation,
  wsParent:rel(currents.wsParent),garbage:rel(Buffer.from('not json')),labelsForAllAbove:[r3,r4,resealAdj,lostIncl,fakeMid].map(c=>W(stage,c,null).label)});
 // 4. Inputs preserved.
 const sIn=Buffer.from(stage),cIn=Buffer.from(r3),tIn=Buffer.from(r2),hb=[h(sIn),h(cIn),h(tIn)];W(sIn,cIn,tIn);
 note('inputs_preserved',[h(sIn),h(cIn),h(tIn)].every((x,i)=>x===hb[i]));
 // 5. Ordinary decode and assessInstall.
 const dec=c=>{try{S.decode(stage,c,ctx);return 'decoded';}catch{return 'refused';}};
 note('decode_and_assessInstall',{decodeParent:dec(r1),decodeChild:dec(r2),assessInstallTypes:[r1,r2,r3,null].map(c=>typeof S.assessInstall(stage,c,ctx)),assessInstallLabels:[r1,r2,r3,null].map(c=>S.assessInstall(stage,c,ctx))});
 // 6. KDF counts.
 let n=0;const orig=crypto.scryptSync;crypto.scryptSync=(...a)=>{n++;return orig(...a);};const k=fn=>{n=0;fn();return n;};
 note('kdf',{parentAbsent:k(()=>W(stage,r1,null)),childWithTemp:k(()=>W(stage,r2,r2)),laterAuthenticated:k(()=>W(stage,r3,null)),
  garbageCurrent:k(()=>W(stage,Buffer.from('x'),null)),missing:k(()=>W(stage,null,null)),damagedStage:k(()=>W(damaged,r1,null)),assessInstallLater:k(()=>S.assessInstall(stage,r3,ctx))});
 crypto.scryptSync=orig;
 fs.writeFileSync(path.join(os.homedir(),'rv18','claude18-probe.json'),JSON.stringify(out,null,2));
}finally{fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
