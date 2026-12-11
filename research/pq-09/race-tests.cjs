const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),req=require('node:module').createRequire(path.join(__dirname,'../pq-01/package.json')),solc=req('solc'),hre=req('hardhat'),E=require('./encoding.cjs'),{e}=E,root=__dirname,cap=16777216n;
async function main(){
 const sources={};for(const f of ['ControlV6Study.sol','TransferStudy.sol','Adversaries.sol'])sources[f]={content:fs.readFileSync(path.join(root,'../pq-06',f),'utf8')};sources['TransferRevokeStudy.sol']={content:fs.readFileSync(path.join(root,'TransferRevokeStudy.sol'),'utf8')};
 const out=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{viaIR:true,optimizer:{enabled:true,runs:200},evmVersion:'cancun',outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}})));assert(!(out.errors||[]).some(x=>x.severity==='error'));
 const provider=new e.BrowserProvider(hre.network.provider),signer=await provider.getSigner(),from=await signer.getAddress(),recipient=await(await provider.getSigner(1)).getAddress();
 async function deploy(n,args=[]){const a=Object.values(out.contracts).map(x=>x[n]).find(Boolean),c=await new e.ContractFactory(a.abi,a.evm.bytecode.object,signer).deploy(...args);await c.waitForDeployment();return c;}
 async function tx(c,m,args){const h=await hre.network.provider.send('eth_sendTransaction',[{from,to:c.target,data:c.interface.encodeFunctionData(m,args),gas:e.toQuantity(cap)}]);const r=await hre.network.provider.send('eth_getTransactionReceipt',[h]);assert.equal(r.status,'0x1');return r;}
 const now=async()=>Number((await hre.network.provider.send('eth_getBlockByNumber',['latest',false])).timestamp),balance=async()=>BigInt(await hre.network.provider.send('eth_getBalance',[recipient,'latest']));
 const mock=await deploy('MockV6Verifier'),token=await deploy('LabToken'),receiver=await deploy('Receiver'),vh=e.keccak256(await provider.getCode(mock.target)),th=e.keccak256(await provider.getCode(token.target)),keys=[0,1,2].map(i=>e.id('races'+i)),checks=[],cases=[];
 async function fresh(){const c=await deploy('TransferRevokeStudy',[mock.target,vh,keys,token.target,th]);await(await signer.sendTransaction({to:c.target,value:1000000n})).wait();return c;}
 async function env(c){return {chain:31337,account:c.target,profile:await c.profile(),keys,tokenCodehash:th};}
 async function request(c){const t=await now();return {epoch:await c.epoch(),nonce:await c.spendNonce(),validAfter:t-1,validUntil:t+600};}
 async function rev(c,s){const d=E.revoke(await env(c),s).digest;assert.equal(await c.revokeDigest(s),d);return [s,[0,2],[E.mock(keys[0],d,E.revokeContext),E.mock(keys[2],d,E.revokeContext)]];}
 async function spend(c,s,patch={}){s={...s,asset:e.ZeroAddress,recipient,amount:10n,feeRecipient:e.ZeroAddress,fee:0n,assetGas:200000,feeGas:50000,...patch};const d=E.transfer(await env(c),s).digest;return [s,[0,2],[E.mock(keys[0],d,E.spendContext),E.mock(keys[2],d,E.spendContext)]];}
 async function reject(c,m,args,label,reason){let err;try{await c[m].staticCall(...args,{gasLimit:cap});}catch(x){err=x;}assert.equal(err?.reason,reason,label);checks.push({label,reason});}
 let c=await fresh(),s=await request(c),r=await rev(c,s),t=await spend(c,s),b=await balance();
 await tx(c,'revokeSpend',r);await reject(c,'transfer',t,'revocation first blocks transfer','spend sequence');await reject(c,'revokeSpend',r,'revocation replay','spend sequence');assert.equal(await balance(),b);cases.push('revocation first: no asset movement');
 c=await fresh();s=await request(c);r=await rev(c,s);t=await spend(c,s);b=await balance();await tx(c,'transfer',t);await reject(c,'revokeSpend',r,'transfer first invalidates revocation','spend sequence');assert.equal(await balance(),b+10n);cases.push('transfer first: transfer remains final in local chain');
 c=await fresh();s=await request(c);r=await rev(c,s);const digest=E.revoke(await env(c),s).digest;
 await reject(c,'revokeSpend',[s,[0,0],r[2]],'single key duplicated','quorum');
 await reject(c,'revokeSpend',[s,r[1],[E.mock(keys[0],digest,E.spendContext),r[2][1]]],'transfer context cannot revoke','signature');
 const transferArgs=await spend(c,s);await reject(c,'revokeSpend',[s,r[1],transferArgs[2]],'transfer approvals cannot revoke','signature');
 await reject(c,'transfer',[transferArgs[0],r[1],r[2]],'revocation approvals cannot spend','signature');
 for(const [patch,reason]of [[{epoch:1},'spend sequence'],[{nonce:1},'spend sequence'],[{validAfter:(await now())+1},'window'],[{validUntil:s.validAfter},'window'],[{validUntil:s.validAfter+3601},'window too wide']])await reject(c,'revokeSpend',await rev(c,{...s,...patch}),Object.keys(patch)[0]+' rejected',reason);
 const twin=await fresh();await reject(twin,'revokeSpend',r,'different account replay','signature');
 // Real control proposal, using mock signatures only to exercise state semantics.
 const next=[3,4,5].map(i=>e.id('races'+i)),h={...await request(c),nonce:await c.controlNonce(),previous:await c.pendingId()},d=E.change(await env(c),h,next).digest;
 await tx(c,'propose',[h,next,[0,2],[E.mock(keys[0],d,E.controlContext),E.mock(keys[2],d,E.controlContext)],next.map((k,i)=>E.mock(k,E.possession(d,i),E.popContext))]);
 const pending=await c.pendingId(),ready=await c.readyAt(),cfg=await c.pendingConfig(),ctrl=await c.controlNonce();r=await rev(c,await request(c));await tx(c,'revokeSpend',r);
 assert.equal(await c.pendingId(),pending);assert.equal(await c.readyAt(),ready);assert.equal(await c.pendingConfig(),cfg);assert.equal(await c.controlNonce(),ctrl);assert.equal(await c.transfersFrozen(),true);cases.push('revocation during freeze preserves pending ID, configuration, deadline, control nonce');
 // Shared guard blocks even a fully authorized revocation from a recipient callback.
 c=await fresh();s=await request(c);r=await rev(c,{...s,nonce:BigInt(s.nonce)+1n});await tx(receiver,'configure',[2,c.target,c.interface.encodeFunctionData('revokeSpend',r)]);t=await spend(c,s,{recipient:receiver.target});await tx(c,'transfer',t);assert.equal(await receiver.reentered(),false);assert.equal(await c.spendNonce(),1n);cases.push('authorized callback cannot revoke during transfer');
 fs.writeFileSync(path.join(root,'results/races.json'),JSON.stringify({checks,cases},null,2)+'\n');console.log(JSON.stringify({checks:checks.length,cases}));
}
main().catch(err=>{console.error(err);process.exitCode=1;});
