'use strict';
// Claude review 15 independent probe. Disposable copy only; writes nothing in the repository.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const C=require('./journal-v3-codec.cjs'),D=require('../pq-16/storage.cjs');
const {create}=require('./assembler-fixtures.cjs'),{collect}=require('./observe.cjs');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const out={};const note=(k,v)=>{out[k]=v;console.log(k,JSON.stringify(v));};
(async()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'claude15-'));try{
 const f=await create(root),{password,journal,source}=f;
 const scope={sourceSessionId:f.binding.sessionId,authorityStoreId:'c'.repeat(64),operationId:'1',binding:f.binding.trusted};
 const context={password,scope,storeId:crypto.randomBytes(32).toString('hex')};
 const trusted={...scope.binding,enrollment:f.binding.enrollment};
 const operation={hash:journal.hash,digest:journal.digest,relay:trusted.relay,relayNonce:'4',data:journal.data,method:'transfer',request:journal.request};
 Object.assign(source.operation,operation);
 const unpack=raw=>D.unseal(JSON.parse(raw).encrypted,password);
 const pack=r=>Buffer.from(JSON.stringify({schema:'Phil.PQ18.SealedJournal.v3',encrypted:D.seal(r,password)}));
 const ev=async last=>({trusted,observation:await collect({rpc:source.rpc,trusted,operation,signerCheckpoints:source.signerCheckpoints,now:'1000',previousInclusion:last?{number:last.number,hash:last.hash}:null})});
 // Independent chain: 3-state cycle (include / receipt lost / include at a different block) to vary recurrence distance.
 const chain=[null,C.begin(context,journal).bytes];let last=null;
 for(let i=2;i<=64;i++){
  const tries=i%3===0?['lose','include']:['include','lose'];let done=false;
  for(const t of tries){if(t==='include')source.include(1);else{source.tx=null;source.receipt=null;}
   const next=C.advance(chain[i-1],context,await ev(last));if(!next.bytes.equals(chain[i-1])){chain.push(next.bytes);done=true;break;}}
  assert(done,'no state change at '+i);
  const r=unpack(chain[i]);assert.equal(r.revision,i);last=r.journal.lastInclusion;
 }
 // 1. Independent digest check of every link.
 let linkBad=0;for(let i=2;i<=64;i++){const h=unpack(chain[i]).ancestorEnvelopeHashes;for(let k=1;k<i;k++)if(h[k-1]!==sha(chain[k]))linkBad++;}
 note('independent_link_digests_checked',{links:63*64/2,bad:linkBad});
 // 2. All 63 adjacent transitions accepted; sampled non-adjacent refused.
 let adjOk=0;for(let i=1;i<64;i++){if(C.checkTransition(chain[i],chain[i+1],context))adjOk++;}
 let nonAdjRefused=0;for(const [i,j] of [[1,3],[2,64],[10,12],[63,63],[64,63],[5,4]]){try{C.checkTransition(chain[i],chain[j],context);}catch{nonAdjRefused++;}}
 note('transitions',{adjacentAccepted:adjOk,nonAdjacentOrReversedRefused:nonAdjRefused,of:6});
 // 3. Pairwise classify: current in {1,2,33,63,64} against every snapshot 1..64.
 const expect=(i,j)=>i===j?'current':j<i?'export_pending':'snapshot_ahead';let pairs=0,pairBad=[];
 for(const i of [1,2,33,63,64])for(let j=1;j<=64;j++){pairs++;const got=C.classify(chain[i],chain[j],context);if(got!==expect(i,j))pairBad.push([i,j,got]);}
 note('pairwise_classify',{pairs,mismatches:pairBad.slice(0,8),count:pairBad.length});
 // 4. Raw whitespace changes at revisions 1, 33, 64.
 const ws={};for(const k of [1,33,64]){const v=Buffer.concat([Buffer.from(' '),chain[k]]);
  ws[k]={selfCurrent:C.classify(v,v,context),vsTrueSameRev:C.classify(chain[k],v,context),
   trueHeadVsVariant:k<64?C.classify(chain[64],v,context):null,variantVsLaterTrue:k<64?C.classify(v,chain[64],context):null,
   transitionFromVariant:k<64?(()=>{try{C.checkTransition(v,chain[k+1],context);return 'accepted';}catch{return 'refused';}})():null};}
 note('whitespace',ws);
 // 5. Two-endpoint limit: forge revision 6 whose 3rd ancestor digest is fabricated; everything else genuine.
 const r6=unpack(chain[6]),fake=[...r6.ancestorEnvelopeHashes];fake[2]=sha(Buffer.from('not a real revision 3'));
 const forged=pack({...r6,ancestorEnvelopeHashes:fake});
 note('two_endpoint_limit',{
  rev2_vs_forged6:C.classify(chain[2],forged,context), // only prefix through index 1 and index 1 digest can be checked
  rev4_vs_forged6:C.classify(chain[4],forged,context),
  forged6_vs_rev2:C.classify(forged,chain[2],context),
  transition5_to_forged6:(()=>{try{C.checkTransition(chain[5],forged,context);return 'accepted';}catch{return 'refused';}})()});
 // 6. Interior reseal-only step is invisible to endpoints: forge revision 7 whose journal equals revision 5 (distance 2) on real ancestry.
 const r7=unpack(chain[7]);const res=pack({...r7,journal:unpack(chain[5]).journal});
 note('distance2_same_journal',{rev5_vs_forged7:C.classify(chain[5],res,context),rev6_vs_forged7:C.classify(chain[6],res,context)});
 // 7. Recurrence distances that occur in the genuine chain.
 const js=chain.slice(1).map(b=>JSON.stringify(unpack(b).journal));const dist=new Set();
 for(let i=0;i<js.length;i++)for(let j=i+1;j<js.length;j++)if(js[i]===js[j])dist.add(j-i);
 note('genuine_recurrence_distances',[...dist].sort((a,b)=>a-b).slice(0,6));
 // 8. Plaintext ceiling under shared seal: largest record plaintext that still fits 512 KiB envelope.
 const env=unpack(chain[64]);note('rev64_sizes',{envelopeBytes:chain[64].length,plaintextBytes:Buffer.byteLength(JSON.stringify(env))});
 fs.writeFileSync(path.join(os.homedir(),'rv15','claude15-probe.json'),JSON.stringify(out,null,2));
}finally{fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
