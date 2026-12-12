'use strict';
// Claude review 17 independent probe for cdd5c35. Disposable copy only.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const B=require('./exact-bytes.cjs'),C=require('./journal-v3-codec.cjs'),E=require('./journal-v3-envelope.cjs'),S=require('./journal-v3-stage.cjs');
const {create}=require('./assembler-fixtures.cjs'),{collect}=require('./observe.cjs');
const out={};const note=(k,v)=>{out[k]=v;console.log(k,JSON.stringify(v));};
const h=b=>crypto.createHash('sha256').update(b).digest('hex');
(async()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'claude17-'));try{
 const f=await create(root),{password,journal,source}=f;
 const scope={sourceSessionId:f.binding.sessionId,authorityStoreId:'e'.repeat(64),operationId:'1',binding:f.binding.trusted};
 const ctx={password,scope,storeId:crypto.randomBytes(32).toString('hex')};
 const trusted={...scope.binding,enrollment:f.binding.enrollment};
 const operation={hash:journal.hash,digest:journal.digest,relay:trusted.relay,relayNonce:'4',data:journal.data,method:'transfer',request:journal.request};
 Object.assign(source.operation,operation);
 const obs=prev=>collect({rpc:source.rpc,trusted,operation,signerCheckpoints:source.signerCheckpoints,previousInclusion:prev,now:'1000'});
 const r1=C.begin(ctx,journal).bytes;source.include(1);
 const r2=C.advance(r1,ctx,{trusted,observation:await obs(null)}).bytes;
 const rec2=E.unseal(E.RECORD,r2,ctx);source.tx=null;source.receipt=null;
 const r3=C.advance(r2,ctx,{trusted,observation:await obs({number:rec2.journal.lastInclusion.number,hash:rec2.journal.lastInclusion.hash})}).bytes;
 const stage=S.build(r1,r2,ctx);
 const A=(cur,st=stage,c=ctx)=>S.assessInstall(st,cur,c);
 // 1. Label matrix with a valid stage.
 const fork2=E.seal(E.RECORD,rec2,ctx);
 note('valid_stage_labels',{
  exactParent:A(r1),installedChild:A(r2),laterGenuine:A(r3),sameRevisionFork:A(fork2),
  wsParent:A(Buffer.concat([Buffer.from(' '),r1])),wsChild:A(Buffer.concat([r2,Buffer.from('\n')])),
  garbage:A(Buffer.from('not json')),missing:A(null),undefinedCurrent:A(undefined),stringCurrent:A(r1.toString()),
  uint8ParentBytes:A(new Uint8Array(r1)),oversize:A(Buffer.alloc(B.MAX_BYTES+1)),
  laterStageForR3:S.assessInstall(S.build(r2,r3,ctx),r3,ctx)});
 // 2. Invalid stage precedence over every current, including exact matches.
 const flip=JSON.parse(stage);flip.encrypted.tag=(flip.encrypted.tag[0]==='0'?'1':'0')+flip.encrypted.tag.slice(1);
 const damaged=Buffer.from(JSON.stringify(flip));
 const reseal=E.seal(E.RECORD,{...rec2,journal:E.unseal(E.RECORD,r1,ctx).journal},ctx);
 const bad={damagedTag:damaged,
  wrongPassword:[stage,{...ctx,password:'x'.repeat(32)}],
  otherStore:[stage,{...ctx,storeId:'f'.repeat(64)}],
  authReversed:E.seal(E.STAGE,{before:B.encode(r2),after:B.encode(r1)},ctx),
  authSkipped:E.seal(E.STAGE,{before:B.encode(r1),after:B.encode(r3)},ctx),
  authSame:E.seal(E.STAGE,{before:B.encode(r1),after:B.encode(r1)},ctx),
  authResealChild:E.seal(E.STAGE,{before:B.encode(r1),after:B.encode(reseal)},ctx),
  authWsBefore:E.seal(E.STAGE,{before:B.encode(Buffer.concat([Buffer.from(' '),r1])),after:B.encode(r2)},ctx),
  recordAsStage:r2, nullStage:null};
 const prec={};for(const [k,v] of Object.entries(bad)){const [st,c]=Array.isArray(v)?v:[v,ctx];prec[k]=[r1,r2,r3,null].map(cur=>S.assessInstall(st,cur,c));}
 note('invalid_precedence',prec);
 // 3. Inputs preserved and outputs are plain strings.
 const sIn=Buffer.from(stage),cIn=Buffer.from(r1),hs=h(sIn),hc=h(cIn);const res=S.assessInstall(sIn,cIn,ctx);
 note('io',{result:res,type:typeof res,stageUnchanged:h(sIn)===hs,currentUnchanged:h(cIn)===hc,
  moduleExports:Object.keys(S),frozen:Object.isFrozen(S)});
 // 4. Ordinary decode remains parent-only.
 const dec=c=>{try{S.decode(stage,c,ctx);return 'decoded';}catch(e){return 'refused:'+String(e.message).slice(0,24);}};
 note('decode_parent_only',{parent:dec(r1),child:dec(r2),later:dec(r3)});
 // 5. KDF counts per path.
 let n=0;const orig=crypto.scryptSync;crypto.scryptSync=(...a)=>{n++;return orig(...a);};
 const count=fn=>{n=0;fn();return n;};
 note('kdf',{validParent:count(()=>A(r1)),validChild:count(()=>A(r2)),validForeign:count(()=>A(r3)),validMissing:count(()=>A(null)),
  damagedTag:count(()=>A(r1,damaged)),authSkipped:count(()=>A(r1,bad.authSkipped)),hexMalformed:count(()=>A(r1,Buffer.from('{"schema":"x"}')))});
 crypto.scryptSync=orig;
 // 6. Would a fourth (current) authentication add information? Classify foreign currents against the validated child.
 note('fourth_auth_information',{laterGenuineVsChild:C.classify(r3,r2,ctx),sameRevForkVsChild:C.classify(fork2,r2,ctx),
  garbageVsChild:C.classify(Buffer.from('not json'),r2,ctx),wsChildVsChild:C.classify(Buffer.concat([r2,Buffer.from('\n')]),r2,ctx)});
 fs.writeFileSync(path.join(os.homedir(),'rv17','claude17-probe.json'),JSON.stringify(out,null,2));
}finally{fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
