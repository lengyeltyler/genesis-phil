const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('package.json'));
const e=req('ethers'),solc=req('solc'),hre=req('hardhat'),root=__dirname,cap=16777216n,hex=x=>'0x'+x;
async function main(){
 const sph=(await import(req.resolve('@noble/post-quantum/slh-dsa.js'))).slh_dsa_sha2_128s;
 const sources={};for(const f of ['SLH128sScratchStudy.sol'])sources[f]={content:fs.readFileSync(f,'utf8')};
 for(const f of ['SLH128sVectorStudy.sol','SLH128sStressStudy.sol','KeyChangeStudy.sol','StressBatchStudy.sol'])sources[f]={content:fs.readFileSync(path.join(root,f),'utf8')};
 const out=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{viaIR:true,optimizer:{enabled:true,runs:200},evmVersion:'cancun',outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}})));
 assert.equal((out.errors||[]).filter(x=>x.severity==='error').length,0,JSON.stringify(out.errors));
 const provider=new e.BrowserProvider(hre.network.provider),signer=await provider.getSigner(),outsider=await provider.getSigner(1);
 async function deploy(name,args=[]){const a=out.contracts[name+'.sol'][name];const c=await new e.ContractFactory(a.abi,a.evm.bytecode.object,signer).deploy(...args);await c.waitForDeployment();return c;}
 const verifier=await deploy('SLH128sScratchStudy'),vectors=await deploy('SLH128sVectorStudy'),stress=await deploy('SLH128sStressStudy');
 const results={date:'2026-12-07',hardfork:'osaka',cap:Number(cap),solc:solc.version(),hardhat:req('hardhat/package.json').version,ethers:e.version,node:process.version,sources:Object.fromEntries(Object.entries(sources).map(([k,v])=>[k,e.sha256(Buffer.from(v.content))])),vectors:[],control:[],stress:[]};
 const nist=JSON.parse(fs.readFileSync(path.join(root,'fixtures/nist-128s.json')));results.nist_sources=nist.provenance;
 for(const g of nist.groups.filter(g=>g.signatureInterface==='external'&&g.preHash==='pure')){
  const expected=nist.expected.find(x=>x.tgId===g.tgId);
  for(const t of g.tests){const want=expected.tests.find(x=>x.tcId===t.tcId).testPassed,args=[hex(t.pk),hex(t.message),hex(t.signature),hex(t.context)];
   assert.equal(await vectors.verify(...args,{gasLimit:cap}),want,'NIST '+t.tcId);
   assert.equal(sph.verify(e.getBytes(args[2]),e.getBytes(args[1]),e.getBytes(args[0]),{context:e.getBytes(args[3])}),want);
   results.vectors.push({tgId:g.tgId,tcId:t.tcId,expected:want,message_bytes:t.message.length/2,context_bytes:t.context.length/2});
  }
 }
 console.log('Published pure vectors passed: '+results.vectors.length);
 const fixtures=JSON.parse(fs.readFileSync('results/public-fixtures.json'));
 for(const c of [verifier,stress]){
  const s=fixtures.samples[0],args=[hex(s.pk),hex(fixtures.message),hex(s.sig),hex(fixtures.context)];
  const accepted=await c.verify(...args,{gasLimit:cap});assert.equal(accepted,c===verifier);
  const receipt=await(await signer.sendTransaction({to:c.target,data:c.interface.encodeFunctionData('verify',args),gasLimit:cap})).wait();
  results.stress.push({variant:c===verifier?'genuine baseline':'synthetic 525 steps per layer, invalid signature result',receipt_gas:Number(receipt.gasUsed),accepted});
 }
 const stressBatch=await deploy('StressBatchStudy',[stress.target]);
 const sample=fixtures.samples[0],stressArgs=[hex(sample.pk),hex(fixtures.message),Array(5).fill(hex(sample.sig)),hex(fixtures.context)];
 assert.equal(await stressBatch.run(...stressArgs,{gasLimit:cap}),0n);
 const stressReceipt=await(await signer.sendTransaction({to:stressBatch.target,data:stressBatch.interface.encodeFunctionData('run',stressArgs),gasLimit:cap})).wait();
 results.stress.push({variant:'five synthetic verifications, continuing after false',receipt_gas:Number(stressReceipt.gasUsed),accepted:0});
 // Differential bridge: variable-message adapter and unchanged fixed-message verifier.
 for(const s of fixtures.samples)assert.equal(await vectors.verify(hex(s.pk),hex(fixtures.message),hex(s.sig),hex(fixtures.context),{gasLimit:cap}),true);
 results.adapter_bridge_positive_cases=fixtures.samples.length;
 const counts=Array.from({length:481},(_,s)=>s+45-((s>>8)+((s>>4)&15)+(s&15))),max=Math.max(...counts);
 results.wots_bound={max_steps_per_layer:max,checksums_at_max:counts.flatMap((n,i)=>n===max?[i]:[]),max_sha256_calls:14*13+1+7*(max+1+9)+2,synthetic_steps_per_layer:525};
 let checks=0;const pairs=Array.from({length:6},()=>sph.keygen());
 try{
  const old=pairs.slice(0,3),next=pairs.slice(3),pks=next.map(x=>e.hexlify(x.publicKey));
  const account=await deploy('KeyChangeStudy',[verifier.target,old.map(x=>x.publicKey)]),twin=await deploy('KeyChangeStudy',[verifier.target,old.map(x=>x.publicKey)]);
  const config=e.keccak256(e.AbiCoder.defaultAbiCoder().encode(['bytes32[3]'],[pks])),ctx=Buffer.from('Phil.PQ02.Control');
  const sign=(pair,d)=>e.hexlify(sph.sign(e.getBytes(d),pair.secretKey,{context:ctx}));
  async function approvals(action,hash){const d=await account.digest(action,hash,0);return [sign(old[0],d),sign(old[2],d)];}
  async function proposal(){return [pks,[0,2],await approvals(1,config),await Promise.all(next.map(async(p,i)=>sign(p,await account.digest(2,config,i))))];}
  async function reject(c,method,args,label){let failed=false;try{await c[method].staticCall(...args,{gasLimit:cap});}catch(err){
   const reasons={'duplicate signer':'quorum','duplicate new key':'keys','cross account replay':'signature','wrong proof slot':'signature','missing proof':'signature','old nonce':'signature','early finalize':'delay','canceled configuration':'delay','wrong exact configuration':'configuration','double finalize':'delay','old epoch':'signature'};
   assert.equal(err.reason,reasons[label],label+' must fail for the intended reason');failed=true;
  }assert(failed,label);checks++;}
  async function send(c,method,args,label){await c[method].staticCall(...args,{gasLimit:cap});const data=c.interface.encodeFunctionData(method,args);const receipt=await(await signer.sendTransaction({to:c.target,data,gasLimit:cap})).wait();assert.equal(receipt.status,1);results.control.push({operation:label,receipt_gas:Number(receipt.gasUsed),calldata_bytes:e.getBytes(data).length});checks++;}
  const args=await proposal();
  await reject(account,'propose',[pks,[0,0],args[2],args[3]],'duplicate signer');
  await reject(account,'propose',[[pks[0],pks[0],pks[2]],args[1],args[2],args[3]],'duplicate new key');
  await reject(twin,'propose',args,'cross account replay');
  const wrongProof=[...args[3]];[wrongProof[0],wrongProof[1]]=[wrongProof[1],wrongProof[0]];
  await reject(account,'propose',[...args.slice(0,3),wrongProof],'wrong proof slot');
  await reject(account,'propose',[pks,args[1],args[2],[args[3][0],args[3][1],'0x']],'missing proof');
  await send(account,'propose',args,'propose: two current approvals plus three new-key proofs');
  assert.equal(await account.transfersFrozen(),true);assert.equal(await account.controlNonce(),1n);checks+=2;
  await reject(account,'propose',args,'old nonce');await reject(account,'finalize',[pks],'early finalize');
  const firstReady=await account.readyAt();await hre.network.provider.send('evm_increaseTime',[3600]);await hre.network.provider.send('evm_mine');
  await send(account,'propose',await proposal(),'replace pending proposal: five signatures');assert((await account.readyAt())>firstReady);checks++;
  await send(account,'cancel',[[0,2],await approvals(3,config)],'cancel: two current approvals');assert.equal(await account.transfersFrozen(),false);checks++;
  await reject(account,'finalize',[pks],'canceled configuration');
  await send(account,'propose',await proposal(),'repropose after cancel: five signatures');
  await hre.network.provider.send('evm_setNextBlockTimestamp',[Number(await account.readyAt())]);await hre.network.provider.send('evm_mine');
  await reject(account,'finalize',[[pks[1],pks[0],pks[2]]],'wrong exact configuration');
  const r=await(await account.connect(outsider).finalize(pks,{gasLimit:cap})).wait();assert.equal(r.status,1);
  results.control.push({operation:'permissionless delayed finalize, separate transaction',receipt_gas:Number(r.gasUsed)});
  assert.equal(await account.epoch(),1n);assert.equal(await account.transfersFrozen(),false);for(let i=0;i<3;i++)assert.equal(await account.keys(i),pks[i]);checks+=6;
  await reject(account,'finalize',[pks],'double finalize');await reject(account,'propose',args,'old epoch');results.control_assertions=checks;
 }finally{for(const p of pairs)p.secretKey.fill(0);}
 fs.writeFileSync(path.join(root,'results/pq02.json'),JSON.stringify(results,null,2)+'\n');console.log(JSON.stringify({...results,sources:undefined,vectors:results.vectors.length,nist_sources:undefined},null,2));
}
main().catch(err=>{console.error(err);process.exitCode=1;});
