// Replays public fixtures against the readable and scratch-memory study verifiers.
const fs=require('node:fs'),assert=require('node:assert/strict');
const e=require('ethers'),solc=require('solc'),hre=require('hardhat');
async function main(){
  const fixtures=JSON.parse(fs.readFileSync('results/public-fixtures.json'));
  const fromHex=x=>Buffer.from(x,'hex');
  const samples=fixtures.samples.map(x=>({pk:fromHex(x.pk),sig:fromHex(x.sig)}));
  const message=fromHex(fixtures.message),context=fromHex(fixtures.context),cap=16777216n;
  const sources={};for(const file of ['SLH128sStudy.sol','SLH128sScratchStudy.sol'])sources[file]={content:fs.readFileSync(file,'utf8')};
  const compiled=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{viaIR:true,
    optimizer:{enabled:true,runs:200},evmVersion:'cancun',outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}}}})));
  assert.equal((compiled.errors||[]).filter(x=>x.severity==='error').length,0,JSON.stringify(compiled.errors));
  const provider=new e.BrowserProvider(hre.network.provider),signer=await provider.getSigner();
  const contracts={};
  async function deploy(file,name,args=[]){const a=compiled.contracts[file][name];const c=await new e.ContractFactory(a.abi,a.evm.bytecode.object,signer).deploy(...args);await c.waitForDeployment();return c;}
  contracts.readable=await deploy('SLH128sStudy.sol','SLH128sStudy');
  contracts.scratch=await deploy('SLH128sScratchStudy.sol','SLH128sScratchStudy');
  let checks=0;
  async function check(pk,msg,sig,ctx,expected){
    for(const c of Object.values(contracts)){assert.equal(await c.verify(pk,msg,sig,ctx,{gasLimit:cap}),expected);checks++;}
  }
  for(const s of samples)await check(s.pk,message,s.sig,context,true);
  const s=samples[0],bad=Buffer.from(message);bad[31]^=1;
  await check(s.pk,bad,s.sig,context,false);await check(samples[1].pk,message,s.sig,context,false);
  await check(s.pk,message,s.sig,Buffer.from('wrong'),false);
  for(const len of [0,15,16,2928,7855,7857])await check(s.pk,message,Buffer.concat([s.sig,Buffer.from([0])]).subarray(0,len),context,false);
  await check(s.pk,message,s.sig,Buffer.alloc(256),false);
  for(let i=0;i<24;i++){const sig=Buffer.from(s.sig);sig[(i*331)%7856]^=1;await check(s.pk,message,sig,context,false);}
  const {slh_dsa_sha2_128s:sph}=await import('@noble/post-quantum/slh-dsa.js');
  const pair=sph.keygen();
  try {
    for(const ctx of [Buffer.alloc(0),Buffer.alloc(255,0xa5)]){
      const sig=sph.sign(message,pair.secretKey,{context:ctx});assert(sph.verify(sig,message,pair.publicKey,{context:ctx}));
      await check(pair.publicKey,message,sig,ctx,true);
    }
  } finally {pair.secretKey.fill(0);}
  const results={date:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago'}).format(new Date()),profile:'FIPS 205 SLH-DSA-SHA2-128s, pure mode',
    description:'Same public fixtures; memory handling changed, signature algorithm unchanged. Verification-only harness.',
    hardfork:'osaka',transaction_cap:Number(cap),node:process.version,solc:solc.version(),
    hardhat:require('hardhat/package.json').version,ethers:require('ethers').version,
    fixture_sha256:e.sha256(fs.readFileSync('results/public-fixtures.json')),
    sources:Object.fromEntries(Object.entries(sources).map(([k,v])=>[k,e.sha256(Buffer.from(v.content))])),
    positive_negative_checks:checks,gas:[]};
  for(const [name,c] of Object.entries(contracts)){
    const batch=await deploy('SLH128sStudy.sol','VerificationBatchStudy',[c.target]);
    for(const count of [1,2,3,5]){
      const args=count===1?[s.pk,message,s.sig,context]:[samples.slice(0,count).map(x=>x.pk),message,samples.slice(0,count).map(x=>x.sig),context];
      const target=count===1?c:batch,method=count===1?'verify':'verifyBatch';
      const data=target.interface.encodeFunctionData(method,args),bytes=e.getBytes(data);
      const zeros=bytes.filter(x=>!x).length,nonzeros=bytes.length-zeros;
      const row={variant:name,signatures:count,calldata_bytes:bytes.length,zero_bytes:zeros,
        standard_calldata_gas:4*zeros+16*nonzeros,eip7623_floor_component:10*zeros+40*nonzeros,eip7976_floor_component:64*bytes.length};
      try{
        // Check the return value: a successful transaction receipt can still return false.
        assert.equal(await target[method](...args,{gasLimit:cap}),true);
        const receipt=await (await signer.sendTransaction({to:target.target,data,gasLimit:cap})).wait();
        assert.equal(receipt.status,1);row.receipt_gas=Number(receipt.gasUsed);row.status='accepted';
      }catch(err){row.status='failed at transaction cap';row.error=err.info?.error?.message||err.error?.message||err.shortMessage||err.message.split('\n')[0];}
      results.gas.push(row);console.log(JSON.stringify(row));
    }
  }
  assert(results.gas.filter(x=>x.variant==='scratch').every(x=>x.status==='accepted'),'Scratch variant must accept all measured batches');
  fs.writeFileSync('results/comparison.json',JSON.stringify(results,null,2)+'\n');
  console.log('PASS '+checks+' differential cases; all scratch batches accepted');
}
main().catch(err=>{console.error(err.message);process.exitCode=1;});
