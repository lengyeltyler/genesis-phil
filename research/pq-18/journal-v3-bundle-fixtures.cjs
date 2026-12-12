'use strict';
// Test-only synthetic encrypted evidence, never a real source.
const crypto=require('node:crypto');
const C=require('./journal-v3-codec.cjs'), S=require('./journal-v3-stage.cjs');
const {create}=require('./assembler-fixtures.cjs'), {collect}=require('./observe.cjs');
const bytes=x=>Buffer.from(JSON.stringify(x));
const file=(name,value)=>({name,type:'regular',value});
const absent=name=>({name,type:'error',value:'ENOENT'});
const roots={source:'/source',authority:'/plans',store:'/sealed'};
const marker='source/pq18-plan-authority.json', reg='source/pq18-journal-registry/1.json';
const exported='source/pq18-journal-snapshots/1.json', temp='store/record.json.staging';
const current='store/record.json', stageName='store/transaction.staging';
const locks=['source/recovery.guard','source/service.lock','store/recovery.guard','store/journal.lock'];
async function bundleFixture(root) {
  const {binding,journal,password,source}=await create(root);
  const sourceSessionId=binding.sessionId, authorityStoreId='a'.repeat(64), operationId='1';
  const storeId=crypto.randomBytes(32).toString('hex');
  const scope={sourceSessionId,authorityStoreId,operationId,binding:binding.trusted};
  const context={password,scope,storeId};
  const trusted={...binding.trusted,enrollment:binding.enrollment};
  const operation={hash:journal.hash,digest:journal.digest,relay:trusted.relay,relayNonce:'4',
    data:journal.data,method:'transfer',request:journal.request};
  Object.assign(source.operation,operation);
  const before=C.begin(context,journal).bytes;
  source.include(1);
  const observation=await collect({rpc:source.rpc,trusted,operation,signerCheckpoints:source.signerCheckpoints,
    previousInclusion:null,now:'1000'});
  const after=C.advance(before,context,{trusted,observation}).bytes;
  const stage=S.build(before,after,context);
  const registration={schema:'Phil.PQ18.JournalRegistration.v2',sourceSessionId,authorityStoreId,
    operationId,directory:roots.store,storeId};
  const rows=[
    file('source/metadata.json',bytes(binding)),
    file(marker,bytes({schema:'Phil.PQ18.PlanAuthority.v1',sourceSessionId,
      sourceDirectory:roots.source,storeDirectory:roots.authority,storeId:authorityStoreId})),
    file('authority/metadata.json',bytes({schema:'Phil.PQ18.Session.v2',kind:'disconnected-plan-store',
      sourceSessionId,storeId:authorityStoreId})),
    file(reg,bytes(registration)),file(exported,before),
    file('store/metadata.json',bytes({schema:'Phil.PQ18.ModelStore.v1',sourceSessionId,
      authorityStoreId,operationId,storeId})),
    file(stageName,stage),file(current,before),absent(temp),
    ...locks.map((name,i)=>file(name,bytes({schema:'Phil.PQ17.LockOwner.v1',purpose:'pq18-review-model',
      lock:name.split('/')[1],instance:String(i).repeat(32),platform:'darwin',hostId:'fixture-host',
      bootId:'fixture-boot',pidNamespace:'',pid:123,processStart:'fixture',createdAt:'2026-12-12T00:00:00Z'})))
  ];
  return {roots,rows,context,before,after,stage};
}
module.exports={bundleFixture};
