const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('package.json')),e=req('ethers'),solc=req('solc'),hre=req('hardhat'),root=__dirname,cap=16777216n;
async function main(){
 const sources={};for(const [name,dir] of [['SLH128sScratchStudy',process.cwd()],['SLH128sV5Study',root],['SLH128sStressStudy',path.join(root,'../pq-02')],['StressBatchStudy',path.join(root,'../pq-02')]])sources[name+'.sol']={content:fs.readFileSync(path.join(dir,name+'.sol'),'utf8')};
 sources['VectorV5.sol']={content:sources['SLH128sV5Study.sol'].content.replace('contract SLH128sV5Study','contract VectorV5').replace('bytes32 message','bytes calldata message')};
 const out=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{viaIR:true,optimizer:{enabled:true,runs:200},evmVersion:'cancun',outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}})));
 assert(!(out.errors||[]).some(x=>x.severity==='error'));
 const provider=new e.BrowserProvider(hre.network.provider),signer=await provider.getSigner(),from=await signer.getAddress();
 async function deploy(name,args=[]){const a=out.contracts[name+'.sol'][name],c=await new e.ContractFactory(a.abi,a.evm.bytecode.object,signer).deploy(...args);await c.waitForDeployment();return c;}
 const old=await deploy('SLH128sScratchStudy'),fixed=await deploy('SLH128sV5Study'),stress=await deploy('SLH128sStressStudy'),batch=await deploy('StressBatchStudy',[stress.target]),vector=await deploy('VectorV5');
 const fixture=JSON.parse(fs.readFileSync('results/public-fixtures.json')),hex=x=>'0x'+x,s=fixture.samples[0],args=[hex(s.pk),hex(fixture.message),hex(s.sig),hex(fixture.context)];
 const results={golden_receipts:[],nist:[],differential_cases:0,source_hashes:Object.fromEntries(Object.entries(sources).map(([k,v])=>[k,e.sha256(Buffer.from(v.content))]))};
 for(const [name,c,method,params,expectedReturn,expectedGas]of [['original',old,'verify',args,true,1694192],['synthetic',stress,'verify',args,false,2593644],['five synthetic',batch,'run',[args[0],args[1],Array(5).fill(args[2]),args[3]],0n,12889344],['masked verifier',fixed,'verify',args,true,null]]){
  assert.equal(await c[method](...params,{gasLimit:cap}),expectedReturn);
  const h=await hre.network.provider.send('eth_sendTransaction',[{from,to:c.target,data:c.interface.encodeFunctionData(method,params),gas:e.toQuantity(cap)}]),r=await hre.network.provider.send('eth_getTransactionReceipt',[h]);assert.equal(r.status,'0x1');const gas=Number(r.gasUsed);if(expectedGas!==null)assert.equal(gas,expectedGas);results.golden_receipts.push({name,gas,expected_gas:expectedGas});
 }
 const nist=JSON.parse(fs.readFileSync(path.join(root,'../pq-02/fixtures/nist-128s.json'))),g=nist.groups.find(x=>x.tgId===19),expected=nist.expected.find(x=>x.tgId===19);
 for(const t of g.tests){const want=expected.tests.find(x=>x.tcId===t.tcId).testPassed;assert.equal(await vector.verify(hex(t.pk),hex(t.message),hex(t.signature),hex(t.context),{gasLimit:cap}),want);results.nist.push({tcId:t.tcId,expected:want});}
 async function compare(params,want){assert.equal(await old.verify(...params,{gasLimit:cap}),want);assert.equal(await fixed.verify(...params,{gasLimit:cap}),want);results.differential_cases++;}
 for(const x of fixture.samples)await compare([hex(x.pk),args[1],hex(x.sig),args[3]],true);
 for(let i=0;i<150;i++){const mutated=[...args],field=i%4,data=Buffer.from(e.getBytes(mutated[field]));data[(i*431)%data.length]^=1<<(i%8);mutated[field]=data;await compare(mutated,false);}
 await compare([args[0],args[1],args[2],Buffer.alloc(256)],false);
 fs.writeFileSync(path.join(root,'results/verifier-check.json'),JSON.stringify(results,null,2)+'\n');console.log(JSON.stringify({receipts:results.golden_receipts,nist:results.nist.length,differential_cases:results.differential_cases}));
}
main().catch(err=>{console.error(err);process.exitCode=1;});
