'use strict';
// Claude review 21 supplement: a byte-preserving clone of the in-memory source gets an independent hold.
const crypto=require('node:crypto'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const C=require('./journal-v3-codec.cjs'),S=require('./journal-v3-stage.cjs'),{createModel}=require('./journal-v3-bundle.cjs');
const {create}=require('./assembler-fixtures.cjs'),{collect}=require('./observe.cjs');
const bytes=x=>Buffer.from(JSON.stringify(x)),file=(name,value)=>({name,type:'regular',value});
const roots={source:'/source',authority:'/plans',store:'/sealed'};
const locks=['source/recovery.guard','source/service.lock','store/recovery.guard','store/journal.lock'];
(async()=>{const root=fs.mkdtempSync(path.join(os.tmpdir(),'claude21c-'));try{
 const {binding,journal,password,source}=await create(root);
 const sourceSessionId=binding.sessionId,authorityStoreId='a'.repeat(64),operationId='1',storeId=crypto.randomBytes(32).toString('hex');
 const scope={sourceSessionId,authorityStoreId,operationId,binding:binding.trusted},context={password,scope,storeId};
 const trusted={...binding.trusted,enrollment:binding.enrollment};
 Object.assign(source.operation,{hash:journal.hash,digest:journal.digest,relay:trusted.relay,relayNonce:'4',data:journal.data,method:'transfer',request:journal.request});
 const before=C.begin(context,journal).bytes;source.include(1);
 const after=C.advance(before,context,{trusted,observation:await collect({rpc:source.rpc,trusted,operation:source.operation,signerCheckpoints:source.signerCheckpoints,previousInclusion:null,now:'1000'})}).bytes;
 const rows=[file('source/metadata.json',bytes(binding)),
  file('source/pq18-plan-authority.json',bytes({schema:'Phil.PQ18.PlanAuthority.v1',sourceSessionId,sourceDirectory:roots.source,storeDirectory:roots.authority,storeId:authorityStoreId})),
  file('authority/metadata.json',bytes({schema:'Phil.PQ18.Session.v2',kind:'disconnected-plan-store',sourceSessionId,storeId:authorityStoreId})),
  file('source/pq18-journal-registry/1.json',bytes({schema:'Phil.PQ18.JournalRegistration.v2',sourceSessionId,authorityStoreId,operationId,directory:roots.store,storeId})),
  file('source/pq18-journal-snapshots/1.json',before),file('store/metadata.json',bytes({schema:'Phil.PQ18.ModelStore.v1',sourceSessionId,authorityStoreId,operationId,storeId})),
  file('store/transaction.staging',S.build(before,after,context)),file('store/record.json',before),{name:'store/record.json.staging',type:'error',value:'ENOENT'},
  ...locks.map((n,i)=>file(n,bytes({schema:'Phil.PQ17.LockOwner.v1',purpose:'pq18-review-model',lock:n.split('/')[1],instance:String(i).repeat(32),platform:'darwin',hostId:'h',bootId:'b',pidNamespace:'',pid:1,processStart:'p',createdAt:'t'})))];
 const clone=st=>({context:structuredClone(st.context),inventory:st.inventory.map(r=>({...r,value:Buffer.isBuffer(r.value)?Buffer.from(r.value):r.value}))});
 const st={context:structuredClone(context),inventory:rows};
 const a=createModel(roots,st).acquire();
 const b=createModel(roots,clone(st)).acquire();
 const out={cloneAcquiredWhileOriginalHeld:true,differentGenerations:a.review.bundle.generation!==b.review.bundle.generation,
  originalDecide:a.decide(a.confirmation),cloneDecide:b.decide(b.confirmation)};
 console.log(JSON.stringify(out));fs.writeFileSync(process.argv[2],JSON.stringify(out,null,2));
}finally{fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e.stack);process.exitCode=1;});
