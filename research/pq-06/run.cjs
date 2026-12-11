const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('package.json')),solc=req('solc'),hre=req('hardhat'),E=require('./encoding.cjs'),{e,Z}=E,root=__dirname,cap=16777216n;
const json=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v,2);
async function main(){
 const sources={};for(const name of ['ControlV6Study.sol','TransferStudy.sol','Adversaries.sol'])sources[name]={content:fs.readFileSync(path.join(root,name),'utf8')};sources['SLH128sV5Study.sol']={content:fs.readFileSync(path.join(root,'../pq-05/SLH128sV5Study.sol'),'utf8')};
 const out=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{viaIR:true,optimizer:{enabled:true,runs:200},evmVersion:'cancun',outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}}}})));
 assert(!(out.errors||[]).some(x=>x.severity==='error'),json(out.errors));
 const provider=new e.BrowserProvider(hre.network.provider),signer=await provider.getSigner(),relay=await signer.getAddress(),recipient=await(await provider.getSigner(1)).getAddress(),feeRecipient=await(await provider.getSigner(2)).getAddress();
 async function deploy(name,args=[]){const a=Object.values(out.contracts).map(x=>x[name]).find(Boolean),c=await new e.ContractFactory(a.abi,a.evm.bytecode.object,signer).deploy(...args);await c.waitForDeployment();return c;}
 const now=async()=>Number((await hre.network.provider.send('eth_getBlockByNumber',['latest',false])).timestamp),balance=async a=>BigInt(await hre.network.provider.send('eth_getBalance',[a,'latest']));
 async function tx(c,m,args,from=relay,gas=cap){const data=c.interface.encodeFunctionData(m,args),hash=await hre.network.provider.send('eth_sendTransaction',[{from,to:c.target,data,gas:e.toQuantity(gas)}]);const receipt=await hre.network.provider.send('eth_getTransactionReceipt',[hash]);assert.equal(receipt.status,'0x1');return receipt;}
 async function fund(c){await(await signer.sendTransaction({to:c.target,value:e.parseEther('10')})).wait();}
 const checks=[],flows=[];
 async function reject(c,m,args,label,reason,gas=cap){let err;try{await c[m].staticCall(...args,{gasLimit:gas});}catch(x){err=x;}assert(err,label);if(reason)assert.equal(err.reason,reason,label);checks.push({label,reason:reason||'revert'});}
 const token=await deploy('LabToken'),receiver=await deploy('Receiver'),feeReceiver=await deploy('Receiver'),mock=await deploy('MockV6Verifier');
 const codeHash=async c=>e.keccak256(await provider.getCode(c.target)),keys=[0,1,2].map(i=>e.id('pq06-key:'+i)),account=await deploy('TransferStudy',[mock.target,await codeHash(mock),keys,token.target,await codeHash(token)]);await fund(account);await tx(token,'mint',[account.target,1000000]);
 async function env(c){return {chain:31337,account:c.target,profile:await c.profile(),keys:await Promise.all([0,1,2].map(i=>c.keys(i))),tokenCodehash:await c.tokenCodehash()};}
 async function spend(c,overrides={}){const t=await now();return {epoch:await c.epoch(),nonce:await c.spendNonce(),validAfter:t-1,validUntil:t+600,asset:e.ZeroAddress,recipient,amount:1000n,feeRecipient,fee:10n,assetGas:200000,feeGas:50000,...overrides};}
 async function mockBundle(s,c=account){const en=await env(c),v=E.transfer(en,s);assert.equal(await c.transferDigest(s),v.digest);return [s,[0,2],[E.mock(en.keys[0],v.digest,E.spendContext),E.mock(en.keys[2],v.digest,E.spendContext)]];}
 async function transferCase(label,overrides,want){const s=await spend(account,overrides),args=await mockBundle(s),before=await account.spendNonce(),cn=await account.controlNonce(),fb=await balance(s.feeRecipient);assert.equal(await account.transfer.staticCall(...args,{gasLimit:cap}),want);
  const r=await tx(account,'transfer',args),event=r.logs.map(x=>{try{return account.interface.parseLog(x);}catch{return null;}}).find(x=>x?.name==='TransferResult');assert(event);assert.equal(event.args.success,want);assert.equal(await account.spendNonce(),before+1n);assert.equal(await account.controlNonce(),cn);assert.equal(await balance(s.feeRecipient),fb+(want?BigInt(s.fee):0n));flows.push({label,success:want,gas:Number(r.gasUsed)});return {s,args};}
 const rb=await balance(recipient),first=await transferCase('ETH success with fixed relay fee',{},true);assert.equal(await balance(recipient),rb+1000n);
 await reject(account,'transfer',first.args,'spend replay','spend sequence');
 const tb=await token.balanceOf(recipient);await transferCase('ERC20 exact true return',{asset:token.target,amount:50n},true);assert.equal(await token.balanceOf(recipient),tb+50n);
 // Each failure must consume the nonce, preserve token balances and pay zero fee.
 for(const [mode,label]of [[1,'writes then false'],[2,'writes then revert'],[3,'no return'],[4,'oversized return'],[6,'out of gas']]){
  await tx(token,'configure',[mode,e.ZeroAddress,'0x']);const a=await token.balanceOf(account.target),b=await token.balanceOf(recipient);
  await transferCase('ERC20 '+label,{asset:token.target,amount:50n},false);assert.equal(await token.balanceOf(account.target),a);assert.equal(await token.balanceOf(recipient),b);
 }
 await tx(token,'configure',[0,e.ZeroAddress,'0x']);
 for(const mode of [1,3]){await tx(receiver,'configure',[mode,e.ZeroAddress,'0x']);const b=await balance(receiver.target);await transferCase('ETH receiver '+(mode===1?'rejects':'exhausts gas'),{recipient:receiver.target},false);assert.equal(await balance(receiver.target),b);}
 await tx(receiver,'configure',[4,e.ZeroAddress,'0x']);await transferCase('ETH ignores oversized return data',{recipient:receiver.target},true);
 await transferCase('insufficient ETH produces consumed failure',{amount:e.parseEther('100')},false);
 // A failed fee payment is an outer revert, including successful token/ETH effects and nonce.
 await tx(feeReceiver,'configure',[1,e.ZeroAddress,'0x']);
 for(const asset of [e.ZeroAddress,token.target]){
  const args=await mockBundle(await spend(account,{asset,feeRecipient:feeReceiver.target})),n=await account.spendNonce(),eth=await balance(recipient),tok=await token.balanceOf(recipient);
  await reject(account,'transfer',args,'fee rejection '+asset,'fee failed');
  let failed=false;try{await tx(account,'transfer',args);}catch{failed=true;}assert(failed);assert.equal(await account.spendNonce(),n);assert.equal(await balance(recipient),eth);assert.equal(await token.balanceOf(recipient),tok);
 }
 // Reentrancy: duplicate spend and cross-function control execution must fail while outer call succeeds.
 let s=await spend(account,{recipient:receiver.target}),bundle=await mockBundle(s);
 await tx(receiver,'configure',[2,account.target,account.interface.encodeFunctionData('transfer',bundle)]);await tx(account,'transfer',bundle);assert.equal(await receiver.reentered(),false);
 s=await spend(account,{asset:token.target});bundle=await mockBundle(s);await tx(token,'configure',[5,account.target,account.interface.encodeFunctionData('transfer',bundle)]);await tx(account,'transfer',bundle);assert.equal(await token.reentered(),false);
 async function header(c=account){const t=await now();return {epoch:await c.epoch(),nonce:await c.controlNonce(),validAfter:t-1,validUntil:t+600,previous:await c.pendingId()};}
 async function control(action,h,c=account){const en=await env(c),d=E[action](en,h).digest;return [h,[0,2],[E.mock(en.keys[0],d,E.controlContext),E.mock(en.keys[2],d,E.controlContext)]];}
 const ih=await header(),ia=await control('invalidate',ih),controlBefore=await account.controlNonce();
 await tx(token,'configure',[5,account.target,account.interface.encodeFunctionData('invalidateNonce',ia)]);await transferCase('token cannot reenter authorized control',{asset:token.target},true);assert.equal(await token.reentered(),false);assert.equal(await account.controlNonce(),controlBefore);
 await tx(token,'configure',[0,e.ZeroAddress,'0x']);
 await tx(feeReceiver,'configure',[2,account.target,account.interface.encodeFunctionData('invalidateNonce',ia)]);
 await transferCase('fee recipient cannot reenter authorized control',{feeRecipient:feeReceiver.target},true);assert.equal(await feeReceiver.reentered(),false);assert.equal(await account.controlNonce(),controlBefore);
 await transferCase('zero-fee transfer',{fee:0n,feeRecipient:e.ZeroAddress},true);
 await transferCase('maximum signed asset gas, fresh ETH recipient',{assetGas:500000,recipient:'0x000000000000000000000000000000000000bEEF'},true);
 const tokenCode=await provider.getCode(token.target),pinned=await mockBundle(await spend(account,{asset:token.target}));
 await hre.network.provider.send('hardhat_setCode',[token.target,tokenCode+'00']);await reject(account,'transfer',pinned,'changed token runtime','asset');await hre.network.provider.send('hardhat_setCode',[token.target,tokenCode]);
 await reject(account,'executeAsset',[e.ZeroAddress,recipient,1,200000],'direct inner execution','self only');
 // Envelope mutation tests run through the contract entry point with unchanged signatures.
 s=await spend(account);bundle=await mockBundle(s);
 for(const patch of [{recipient:feeRecipient},{amount:1001n},{fee:11n},{feeRecipient:recipient},{assetGas:210000},{feeGas:60000},{validUntil:s.validUntil+1}])await reject(account,'transfer',[{...s,...patch},bundle[1],bundle[2]],'signed field '+Object.keys(patch)[0],'signature');
 for(const [patch,reason]of [[{asset:receiver.target},'asset'],[{recipient:e.ZeroAddress},'recipient/amount'],[{assetGas:9999},'gas bounds'],[{fee:0n},'fee recipient'],[{validUntil:s.validAfter+3601},'window too wide'],[{epoch:99},'spend sequence']])await reject(account,'transfer',await mockBundle({...s,...patch}),'invalid '+Object.keys(patch)[0],reason);
 await reject(account,'transfer',[s,[0,0],bundle[2]],'single key duplicated','quorum');
 await reject(account,'transfer',[s,bundle[1],[E.mock(keys[0],E.transfer(await env(account),s).digest,E.controlContext),bundle[2][1]]],'control context cannot spend','signature');
 // Enough gas for mock authorization but not signed execution budget: no nonce consumption.
 const low=await mockBundle(await spend(account,{assetGas:500000})),sn=await account.spendNonce();await reject(account,'transfer',low,'underfunded relay','insufficient execution gas',200000n);assert.equal(await account.spendNonce(),sn);
 // Independent lanes and real freeze enforcement.
 const queued=await mockBundle(await spend(account)),cn=await account.controlNonce();await tx(account,'invalidateNonce',await control('invalidate',await header()));assert.equal(await account.spendNonce(),sn);assert.equal(await account.controlNonce(),cn+1n);await tx(account,'transfer',queued);
 const next=[3,4,5].map(i=>e.id('pq06-key:'+i)),h=await header(),en=await env(account),d=E.change(en,h,next).digest,pa=[h,next,[0,2],[E.mock(keys[0],d,E.controlContext),E.mock(keys[2],d,E.controlContext)],next.map((k,i)=>E.mock(k,E.possession(d,i),E.popContext))];
 const preEpochBundle=await mockBundle(await spend(account));await tx(account,'propose',pa);await reject(account,'transfer',preEpochBundle,'pending change freezes transfer','frozen');
 await tx(account,'cancel',await control('cancel',await header()));assert.equal(await account.transfersFrozen(),false);
 const h2=await header(),d2=E.change(await env(account),h2,next).digest;await tx(account,'propose',[h2,next,[0,2],[E.mock(keys[0],d2,E.controlContext),E.mock(keys[2],d2,E.controlContext)],next.map((k,i)=>E.mock(k,E.possession(d2,i),E.popContext))]);
 await hre.network.provider.send('evm_setNextBlockTimestamp',[Number(await account.readyAt())]);await hre.network.provider.send('evm_mine');await tx(account,'finalize',[await account.pendingId(),next]);await reject(account,'transfer',preEpochBundle,'old epoch spend','spend sequence');
 await transferCase('new epoch keys can spend',{},true);
 // Real SLH two-key transfers; no mock signatures for these receipts.
 const real=await deploy('SLH128sV5Study'),sph=(await import(req.resolve('@noble/post-quantum/slh-dsa.js'))).slh_dsa_sha2_128s,pairs=Array.from({length:3},()=>sph.keygen()),realFlows=[];
 try{
  const c=await deploy('TransferStudy',[real.target,await codeHash(real),pairs.map(p=>p.publicKey),token.target,await codeHash(token)]);await fund(c);await tx(token,'mint',[c.target,10000]);
  for(const asset of [e.ZeroAddress,token.target]){
   const s=await spend(c,{asset}),en=await env(c),v=E.transfer(en,s),sign=i=>e.hexlify(sph.sign(e.getBytes(v.digest),pairs[i].secretKey,{context:e.toUtf8Bytes(E.spendContext)})),args=[s,[0,2],[sign(0),sign(2)]];
   assert.equal(await c.transferDigest(s),v.digest);assert.equal(await c.transfer.staticCall(...args,{gasLimit:cap}),true);
   const beforeEth=await balance(recipient),beforeTok=await token.balanceOf(recipient),beforeFee=await balance(feeRecipient),r=await tx(c,'transfer',args,await(await provider.getSigner(3)).getAddress());
   assert.equal(await balance(feeRecipient),beforeFee+s.fee);if(asset===e.ZeroAddress)assert.equal(await balance(recipient),beforeEth+s.amount);else assert.equal(await token.balanceOf(recipient),beforeTok+s.amount);
   await reject(c,'transfer',args,'real replay '+asset,'spend sequence');realFlows.push({asset,gas:Number(r.gasUsed)});
   fs.writeFileSync(path.join(root,'results/transfer-vector-'+(asset===e.ZeroAddress?'eth':'erc20')+'.json'),json({environment:en,request:s,...v})+'\n');
  }
 }finally{pairs.forEach(p=>p.secretKey.fill(0));}
 const results={date:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago'}).format(new Date()),scope:'local Hardhat Osaka, Cancun bytecode, no public assets',solc:solc.version(),hardhat:req('hardhat/package.json').version,node:process.version,source_hashes:Object.fromEntries(Object.entries(sources).map(([k,v])=>[k,e.sha256(Buffer.from(v.content))])),rejections:checks,mock_flows:flows,real_transfers:realFlows,reentrancy_checks:['ETH duplicate spend','token duplicate spend','token authorized control','fee recipient authorized control'],runtime_bytes:out.contracts['TransferStudy.sol'].TransferStudy.evm.deployedBytecode.object.length/2};
 fs.writeFileSync(path.join(root,'results/pq06.json'),json(results)+'\n');console.log(json({rejection_checks:checks.length,mock_flows:flows,real_transfers:realFlows,runtime_bytes:results.runtime_bytes}));
}
main().catch(err=>{console.error(err);process.exitCode=1;});
