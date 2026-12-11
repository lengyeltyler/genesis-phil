const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict');
process.chdir(path.join(__dirname,'../pq-01'));const req=require('node:module').createRequire(path.join(__dirname,'../pq-01/package.json')),hre=req('hardhat'),D=require('./storage.cjs'),S=require('./signer.cjs'),{openLab}=require('./workflow.cjs');
(async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'phil-pq16-coordinator-')),password=crypto.randomBytes(32).toString('hex'),rpc=(m,p=[])=>hre.network.provider.send(m,p);let lab;
try{
 lab=await openLab({testing:true,directory:dir,rpc,createPassword:password});const original=fs.readFileSync(path.join(dir,'keys.json'));await lab.unlock(password);const account=lab.info().account;
 let maxOperationBytes=0,maxSignerBytes=0;const milestones=[];
 for(let i=0;i<105;i++){
  const op=await lab.prepare(i%2?'token':'eth');for(const slot of [0,2])await lab.sign(op.id,slot,async(_screen,d)=>'APPROVE '+d);
  await lab.submit(op.id);assert.equal((await lab.reconcile(op.id)).state,'confirmed_local');
  const file=path.join(dir,'operations',op.id+'.json'),record=D.unseal(D.read(file),password).operation;assert(record.compacted);assert.deepEqual(record.signatures,[]);assert(!record.data&&!record.display);maxOperationBytes=Math.max(maxOperationBytes,fs.statSync(file).size);
  for(const slot of [0,2])maxSignerBytes=Math.max(maxSignerBytes,fs.statSync(lab.testing.signerPaths(slot).state).size);
  if((i+1)%10===0){await lab.lock();await lab.unlock(password);assert.equal(lab.list().length,i+1);const key=D.unseal(D.read(path.join(dir,'keys.json')),password);for(const device of key.secrets.devices){const status=await S.inspect(lab.testing.signerPaths(device.slot),device.password);assert(status.intents<=1);assert.equal(status.floor.nonce,String(i));}console.log('Completed '+(i+1)+' real transfers; lock/unlock and compacted signer checks passed.');}
  if([35,70].includes(i+1)){await lab.close();lab=await openLab({testing:true,directory:dir,rpc});assert(lab.info().locked);await lab.unlock(password);assert.equal(lab.info().account,account);milestones.push({reopenedAt:i+1});}
 }
 await lab.close();lab=await openLab({testing:true,directory:dir,rpc});await lab.unlock(password);assert.equal(lab.list().length,105);assert(lab.list().every(x=>x.state==='confirmed_local'));assert.deepEqual(fs.readFileSync(path.join(dir,'keys.json')),original);
 fs.writeFileSync(path.join(__dirname,'results/coordinator-soak.json'),JSON.stringify({realTransfers:105,realWalletSignatures:210,reopenMilestones:milestones,finalReopened:true,keyRecordUnchanged:true,maxOperationBytes,maxSignerBytes,scope:'Actual SLH-DSA, proofs and transfers on local EVM; same-process engine reconstruction plus lock/unlock. Separate-process restart is tested in integration.'},null,2)+'\n');console.log('105-transfer coordinator soak passed.');
}finally{if(lab)await lab.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
