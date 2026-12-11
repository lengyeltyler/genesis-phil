const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('package.json')),solc=req('solc'),hre=req('hardhat');
const E=require('./encoding.cjs'),{e,Z}=E,root=__dirname,cap=16777216n;
const sources={'ControlStudy.sol':{content:fs.readFileSync(path.join(root,'ControlStudy.sol'),'utf8')},'SLH128sScratchStudy.sol':{content:fs.readFileSync('SLH128sScratchStudy.sol','utf8')}};
const json=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v,2);
async function main(){
 const out=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{viaIR:true,optimizer:{enabled:true,runs:200},evmVersion:'cancun',outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}})));
 assert(!(out.errors||[]).some(x=>x.severity==='error'),json(out.errors));
 const provider=new e.BrowserProvider(hre.network.provider),signer=await provider.getSigner(),from=await signer.getAddress();
 async function deploy(name,args=[]){const a=out.contracts[name==='SLH128sScratchStudy'?'SLH128sScratchStudy.sol':'ControlStudy.sol'][name];const c=await new e.ContractFactory(a.abi,a.evm.bytecode.object,signer).deploy(...args);await c.waitForDeployment();return c;}
 async function now(){return Number((await hre.network.provider.send('eth_getBlockByNumber',['latest',false])).timestamp);}
 async function send(c,method,args){const hash=await hre.network.provider.send('eth_sendTransaction',[{from,to:c.target,data:c.interface.encodeFunctionData(method,args),gas:e.toQuantity(cap)}]);const r=await hre.network.provider.send('eth_getTransactionReceipt',[hash]);assert.equal(r.status,'0x1');return {gas:Number(r.gasUsed),timestamp:await now()};}
 const mock=await deploy('MockV3Verifier'),mockProfile=E.profile(mock.target,e.keccak256(await provider.getCode(mock.target)));
 const results={date:'2026-12-07',schema:'Phil.PQ.ControlEnvelope.v1 candidate freeze',toolchain:{node:process.version,solc:solc.version(),hardhat:req('hardhat/package.json').version},source_hashes:Object.fromEntries(Object.entries(sources).map(([k,v])=>[k,e.sha256(Buffer.from(v.content))])),randomized:[],encoding:[],recovery:null};
 for(const seed of [20261207,1776,481516]){
  let rng=seed>>>0;function rand(n){rng^=rng<<13;rng^=rng>>>17;rng^=rng<<5;return(rng>>>0)%n;}
  let serial=0;const newKeys=()=>[0,1,2].map(()=>e.id('mock-key:'+seed+':'+serial++));
  let state={keys:newKeys(),epoch:0,nonce:0,pending:Z,config:Z,due:0,next:null,retired:[]};
  const c=await deploy('ControlStudy',[mock.target,state.keys]);assert.equal(await c.profile(),mockProfile);
  const env=()=>({chain:31337,account:c.target,profile:mockProfile,keys:state.keys});
  let accepted=0,rejected=0,finalized=0;const coverage={};
  for(let step=0;step<120;step++){
   await hre.network.provider.send('evm_increaseTime',[1+rand(200000)]);await hre.network.provider.send('evm_mine');const t=await now();
   const h={epoch:state.epoch,nonce:state.nonce,validAfter:t-1,validUntil:t+600,previous:state.pending};
   const operation=rand(3),fault=rand(10);let method,args,reason=null,next,digest;
   if(operation===0){
    method='propose';next=newKeys();
    if(fault===1){h.nonce++;reason='sequence';}if(fault===2){h.epoch++;reason='sequence';}
    if(fault===3){h.validUntil=t-2;h.validAfter=t-3;reason='window';}
    if(fault===4){h.previous=e.id('wrong');reason='pending';}
    if(fault===5){next[1]=next[0];reason='keys';}
    if(fault===6 && state.retired.length){next[0]=state.retired[0];reason='retired';}
    digest=E.change(env(),h,next).digest;assert.equal(await c.changeDigest(h,next),digest);
    const slots=fault===7?[0,0]:[0,2];if(fault===7)reason='quorum';
    const sigs=slots.map(i=>E.mock(state.keys[i],digest,E.controlContext));
    const proofs=next.map((pk,i)=>E.mock(pk,E.possession(digest,i),E.popContext));
    if(fault===8){proofs[2]=Z;reason='signature';}if(fault===9){sigs[0]=E.mock(state.keys[0],digest,E.popContext);reason='signature';}
    args=[h,next,slots,sigs,proofs];
   }else if(operation===1){
    method='cancel';if(state.pending===Z)reason='empty';
    if(fault===1){h.nonce++;reason='sequence';}
    if(fault===2){h.validAfter=t+60;reason='window';}
    if(fault===3){h.previous=e.id('stale-pending');reason='pending';}
    digest=E.cancel(env(),h).digest;assert.equal(await c.cancelDigest(h),digest);
    const slots=fault===4?[1,1]:[1,2],sigs=slots.map(i=>E.mock(state.keys[i],digest,E.controlContext));
    if(fault===4 && !reason)reason='quorum';if(fault===5){sigs[0]=Z;if(!reason)reason='signature';}
    args=[h,slots,sigs];
   }else{
    method='finalize';next=state.next||newKeys();let id=state.pending;
    if(state.pending===Z)reason='pending';else if(t<state.due)reason='delay';
    if(fault===1){id=e.id('old-proposal');reason='pending';}
    if(fault===2){next=newKeys();if(!reason)reason='configuration';}
    args=[id,next];
   }
   coverage[method+':'+(reason||'accepted')]=(coverage[method+':'+(reason||'accepted')]||0)+1;
   if(reason){let err;try{await c[method].staticCall(...args,{gasLimit:cap});}catch(x){err=x;}assert(err,'must reject '+method+':'+reason);assert.equal(err.reason,reason);rejected++;}
   else{
    const r=await send(c,method,args);accepted++;
    if(method==='propose'){state.nonce++;state.pending=digest;state.config=E.config(mockProfile,next);state.due=r.timestamp+172800;state.next=next;}
    if(method==='cancel'){state.nonce++;state.pending=Z;state.config=Z;state.due=0;state.next=null;}
    if(method==='finalize'){state.retired.push(...state.keys.filter(k=>!next.includes(k)));state.keys=next;state.epoch++;state.pending=Z;state.config=Z;state.due=0;state.next=null;finalized++;}
   }
   const actual=await Promise.all([c.epoch(),c.controlNonce(),c.pendingId(),c.pendingConfig(),c.readyAt(),c.transfersFrozen(),c.keys(0),c.keys(1),c.keys(2)]);
   assert.deepEqual(actual,[BigInt(state.epoch),BigInt(state.nonce),state.pending,state.config,BigInt(state.due),state.pending!==Z,...state.keys]);
   for(const k of state.retired)assert.equal(await c.retired(k),true);
  }
  assert(finalized>0);results.randomized.push({seed,steps:120,accepted,rejected,finalized,coverage});console.log('PASS randomized seed '+seed);
 }
 // Targeted boundaries and same-configuration replacement, with the forgeable double.
 const boundaryKeys=[0,1,2].map(i=>e.id('boundary:'+i)),boundaryNext=[3,4,5].map(i=>e.id('boundary:'+i));
 const b=await deploy('ControlStudy',[mock.target,boundaryKeys]);
 const be={chain:31337,account:b.target,profile:mockProfile,keys:boundaryKeys};let targeted=0;
 async function rejection(c,method,args,reason){let err;try{await c[method].staticCall(...args,{gasLimit:cap});}catch(x){err=x;}assert.equal(err?.reason,reason);targeted++;}
 function ba(h){const d=E.change(be,h,boundaryNext).digest;return [h,boundaryNext,[0,1],boundaryKeys.slice(0,2).map(k=>E.mock(k,d,E.controlContext)),boundaryNext.map((k,i)=>E.mock(k,E.possession(d,i),E.popContext))];}
 let bt=await now(),bh={epoch:0,nonce:0,validAfter:bt,validUntil:bt,previous:Z};
 await b.propose.staticCall(...ba(bh),{gasLimit:cap});targeted++; // both endpoints inclusive
 await rejection(b,'propose',ba({...bh,validAfter:bt+1,validUntil:bt+60}),'window');
 await rejection(b,'propose',ba({...bh,validAfter:bt-2,validUntil:bt-1}),'window');
 bh={...bh,validUntil:bt+600};await send(b,'propose',ba(bh));let first=await b.pendingId(),firstDue=await b.readyAt();
 await hre.network.provider.send('evm_increaseTime',[60]);await hre.network.provider.send('evm_mine');
 bh={...bh,nonce:1,previous:first};await send(b,'propose',ba(bh));let second=await b.pendingId();
 assert.notEqual(first,second);assert((await b.readyAt())>firstDue);targeted+=2;
 await rejection(b,'finalize',[first,boundaryNext],'pending');
 await hre.network.provider.send('evm_setNextBlockTimestamp',[Number(await b.readyAt())-1]);await hre.network.provider.send('evm_mine');
 await rejection(b,'finalize',[second,boundaryNext],'delay');
 await hre.network.provider.send('evm_increaseTime',[1]);await hre.network.provider.send('evm_mine');
 await b.finalize.staticCall(second,boundaryNext,{gasLimit:cap});targeted++;
 const savedCode=await provider.getCode(mock.target);await hre.network.provider.send('hardhat_setCode',[mock.target,'0x00']);
 await rejection(b,'finalize',[second,boundaryNext],'codehash');
 await hre.network.provider.send('hardhat_setCode',[mock.target,savedCode]);await send(b,'finalize',[second,boundaryNext]);
 const retiredHeader={epoch:1,nonce:2,validAfter:0,validUntil:(await now())+600,previous:Z};
 await rejection(b,'propose',[retiredHeader,boundaryKeys,[0,1],['0x','0x'],['0x','0x','0x']],'retired');
 results.targeted_boundary_checks=targeted;
 // Canonical byte vectors; all fields are static, so independently assemble ABI words.
 const env={chain:31337,account:'0x1111111111111111111111111111111111111111',profile:E.profile('0x2222222222222222222222222222222222222222',e.id('runtime')),keys:[0,1,2].map(i=>e.id('vector-key-'+i))};
 const next=[3,4,5].map(i=>e.id('vector-key-'+i)),h={epoch:7,nonce:12,validAfter:1800000000,validUntil:1800000600,previous:Z};
 const base=E.change(env,h,next);
 const manual='0x'+base.values.map((v,i)=>base.types[i]==='bytes32'?v.slice(2):base.types[i]==='address'?v.slice(2).padStart(64,'0'):BigInt(v).toString(16).padStart(64,'0')).join('');assert.equal(base.encoded,manual);
 results.encoding.push({name:'propose',environment:env,header:h,next,...base,proofs:next.map((_,i)=>E.possession(base.digest,i))});
 const replace={...h,nonce:13,previous:base.digest};results.encoding.push({name:'replace',environment:env,header:replace,next,...E.change(env,replace,next)});
 results.encoding.push({name:'cancel',environment:env,header:replace,...E.cancel(env,replace)});
 // Independent child-process signers restore encrypted test backups; no key enters this parent.
 const {worker}=require('./signer-driver.cjs');const crypto=require('node:crypto');
 const password=()=>crypto.randomBytes(32).toString('hex'),devices=[];
 for(let i=0;i<6;i++){const pass=password(),created=await worker({op:'create',password:pass});devices.push({pass,...created});}
 const real=await deploy('SLH128sScratchStudy'),old=devices.slice(0,3),fresh=devices.slice(3),nextKeys=fresh.map(d=>d.pk);
 const account=await deploy('ControlStudy',[real.target,old.map(d=>d.pk)]),realProfile=E.profile(real.target,e.keccak256(await provider.getCode(real.target)));
 const t=await now(),rh={epoch:0,nonce:0,validAfter:t-1,validUntil:t+600,previous:Z};
 const re={chain:31337,account:account.target,profile:realProfile,keys:old.map(d=>d.pk)},proposal=E.change(re,rh,nextKeys);
 const publicRequest={schema:'Phil.PQ.ControlEnvelope.v1',environment:re,header:rh,nextKeys,expectedDigest:proposal.digest};
 async function sign(d,role,slot,request=publicRequest,pass=d.pass){return worker({op:'restore-sign',password:pass,backup:d.backup,request,role,slot});}
 let wrongPassword=false;try{await sign(old[1],'approval',1,publicRequest,password());}catch{wrongPassword=true;}assert(wrongPassword);
 let tamperRejected=false;try{await sign(old[1],'approval',1,{...publicRequest,nextKeys:[...nextKeys].reverse()});}catch{tamperRejected=true;}assert(tamperRejected);
 // Device 0 is unavailable; only restored recovery devices 1 and 2 authorize.
 const signatures=await Promise.all([sign(old[1],'approval',1),sign(old[2],'approval',2)]);
 const proofs=await Promise.all(fresh.map((d,i)=>sign(d,'possession',i)));
 assert.equal(await account.changeDigest(rh,nextKeys),proposal.digest);
 // Mutate every encoded envelope word against an actual SLH signature.
 let bindingChecks=0;
 assert.equal(await real.verify(old[1].pk,proposal.digest,signatures[0].sig,e.toUtf8Bytes(E.controlContext),{gasLimit:cap}),true);
 for(let i=0;i<proposal.values.length;i++){
  const values=[...proposal.values],type=proposal.types[i];
  values[i]=type==='bytes32'?e.id('mutated-field-'+i):type==='address'?'0x3333333333333333333333333333333333333333':BigInt(values[i])+1n;
  assert.equal(await real.verify(old[1].pk,E.hash(proposal.types,values),signatures[0].sig,e.toUtf8Bytes(E.controlContext),{gasLimit:cap}),false);bindingChecks++;
 }
 assert.equal(await real.verify(old[1].pk,proposal.digest,signatures[0].sig,e.toUtf8Bytes(E.popContext),{gasLimit:cap}),false);bindingChecks++;
 results.real_signature_binding_rejections=bindingChecks;
 const receipt=await send(account,'propose',[rh,nextKeys,[1,2],signatures.map(x=>x.sig),proofs.map(x=>x.sig)]);
 assert.equal(await account.transfersFrozen(),true);
 await hre.network.provider.send('evm_setNextBlockTimestamp',[Number(await account.readyAt())]);await hre.network.provider.send('evm_mine');
 const final=await send(account,'finalize',[proposal.digest,nextKeys]);
 assert.equal(await account.epoch(),1n);assert.equal(await account.transfersFrozen(),false);
 for(let i=0;i<3;i++){assert.equal(await account.keys(i),nextKeys[i]);assert.equal(await account.retired(old[i].pk),true);}
 results.recovery={mode:'same-host child-process restore/sign simulation, NOT physical air gap',unavailable_slot:0,authorizing_slots:[1,2],new_possession_proofs:3,wrong_password_rejected:wrongPassword,tampered_request_rejected:tamperRejected,proposal_gas:receipt.gas,finalization_gas:final.gas,public_request:publicRequest,signer_receipts:[...signatures,...proofs].map(({sig,...rest})=>rest)};
 for(const d of devices){d.pass=null;d.backup=null;}
 fs.writeFileSync(path.join(root,'results/pq03.json'),json(results)+'\n');
 fs.writeFileSync(path.join(root,'results/signing-vectors.json'),json(results.encoding)+'\n');
 console.log(json({randomized:results.randomized.map(({coverage,...x})=>x),recovery:{...results.recovery,public_request:undefined,signer_receipts:undefined},vectors:results.encoding.length}));
}
main().catch(err=>{console.error(err);process.exitCode=1;});
