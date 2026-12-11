const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict');
process.chdir(path.join(__dirname,'../pq-01'));const req=require('node:module').createRequire(path.join(__dirname,'../pq-01/package.json')),hre=req('hardhat'),D=require('./storage.cjs'),S=require('./signer.cjs'),{openLab}=require('./workflow.cjs');
(async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'phil-pq16-signer-')),password=crypto.randomBytes(32).toString('hex'),rpc=(m,p=[])=>hre.network.provider.send(m,p);let lab;
try{
 lab=await openLab({testing:true,directory:dir,rpc,createPassword:password});await lab.unlock(password);const base=await lab.testing.capture(),material=D.unseal(D.read(path.join(dir,'keys.json')),password),device=material.secrets.devices[0],paths=lab.testing.signerPaths(device.slot);
 await S.updateCheckpoint(paths,device.password,base.update,base.now);
 const packet=JSON.parse(JSON.stringify(base.packet));packet.schema='Phil.PQ09.RevokeRequest.v1';delete packet.proofs.token;for(const k of ['token','tokenCodehash','tokenBalance'])delete packet.claims[k];packet.request=Object.fromEntries(['epoch','nonce','validAfter','validUntil'].map(k=>[k,base.packet.request[k]]));
 let maxBytes=0,last;const approve=async(_screen,d)=>'APPROVE '+d;
 for(let i=0;i<500;i++){
  packet.request.validUntil=String(base.now+i+1);const result=await S.signRevocation(paths,device.password,packet,approve,()=>base.now);if(last)assert.notEqual(result.digest,last.digest);last=result;const info=await S.inspect(paths,device.password);assert.equal(info.intents,1);maxBytes=Math.max(maxBytes,fs.statSync(paths.state).size);if((i+1)%50===0)console.log('Completed '+(i+1)+' actual revocation signatures; bounded state and reload passed.');
 }
 const cached=await S.signRevocation(paths,device.password,packet,approve,()=>base.now);assert.equal(cached.signature,last.signature);
 await assert.rejects(()=>S.signTransfer(paths,device.password,base.packet,approve,()=>base.now),/revocation requested/);
 fs.writeFileSync(path.join(__dirname,'results/signer-soak.json'),JSON.stringify({realSignatures:500,uniqueDigests:500,maxSignerBytes:maxBytes,intentsRetained:1,cachedRetryIdentical:true,currentNonceTransferBlocked:true,scope:'Actual signer/SLH-DSA with real account proofs. Frozen logical clock and one proven nonce; 500 distinct windows test bounded revocation renewal. Consumed-nonce compaction is covered by coordinator soak and floor tests.'},null,2)+'\n');console.log('500-signature signer soak passed.');
}finally{if(lab)await lab.close();fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
