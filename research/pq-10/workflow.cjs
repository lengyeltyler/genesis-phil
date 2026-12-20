// Disposable single-process lab coordinator. No production or external RPC support.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.join(__dirname,'../pq-01/package.json')),e=req('ethers'),solc=req('solc'),hre=req('hardhat'),E=require('../pq-09/encoding.cjs'),{review}=require('../pq-09/review.cjs');
const S=require('../pq-09/signer.cjs');
const root=__dirname,cap=16777216n,clone=x=>JSON.parse(JSON.stringify(x)),json=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v,2);
async function openLab({testing=false,readOnlySetup=false}={}){
 assert(typeof readOnlySetup==='boolean' && !(readOnlySetup && testing),'invalid lab mode');
 const sources={};for(const f of ['ControlV6Study.sol','TransferStudy.sol','Adversaries.sol'])sources[f]={content:fs.readFileSync(path.join(root,'../pq-06',f),'utf8')};sources['SLH128sV5Study.sol']={content:fs.readFileSync(path.join(root,'../pq-05/SLH128sV5Study.sol'),'utf8')};
 sources['TransferRevokeStudy.sol']={content:fs.readFileSync(path.join(root,'../pq-09/TransferRevokeStudy.sol'),'utf8')};
 const compiled=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{viaIR:true,optimizer:{enabled:true,runs:200},evmVersion:'cancun',outputSelection:{'*':{'*':['abi','evm.bytecode.object','storageLayout']}}}})));
 assert(!(compiled.errors||[]).some(x=>x.severity==='error'),json(compiled.errors));const artifact=n=>Object.values(compiled.contracts).map(x=>x[n]).find(Boolean);
 const provider=new e.BrowserProvider(hre.network.provider),signer=await provider.getSigner(),from=await signer.getAddress(),recipient=await(await provider.getSigner(1)).getAddress(),fee=await(await provider.getSigner(2)).getAddress();
 async function deploy(n,args=[]){const a=artifact(n),c=await new e.ContractFactory(a.abi,a.evm.bytecode.object,signer).deploy(...args);await c.waitForDeployment();return c;}
 async function tx(c,m,args){const hash=await hre.network.provider.send('eth_sendTransaction',[{from,to:c.target,data:c.interface.encodeFunctionData(m,args),gas:e.toQuantity(cap)}]);const r=await hre.network.provider.send('eth_getTransactionReceipt',[hash]);assert.equal(r.status,'0x1');return r;}
 const sph=(await import(req.resolve('@noble/post-quantum/slh-dsa.js'))).slh_dsa_sha2_128s,pairs=Array.from({length:3},()=>sph.keygen());
 let temp,publisher;
 try{
  const token=await deploy('LabToken'),verifier=await deploy('SLH128sV5Study'),codehash=async c=>e.keccak256(await provider.getCode(c.target)),vh=await codehash(verifier),th=await codehash(token),keys=pairs.map(p=>e.hexlify(p.publicKey));
  const account=await deploy('TransferRevokeStudy',[verifier.target,vh,keys,token.target,th]);await(await signer.sendTransaction({to:account.target,value:e.parseEther('10')})).wait();await tx(token,'mint',[account.target,1000000]);
  const storage=artifact('TransferRevokeStudy').storageLayout.storage,slot=label=>{const x=storage.find(x=>x.label===label);assert(x&&x.offset===0);return x.slot;},keySlot=BigInt(slot('keys'));
  const slots={key0:keySlot.toString(),key1:(keySlot+1n).toString(),key2:(keySlot+2n).toString(),...Object.fromEntries(['epoch','controlNonce','pendingId','pendingConfig','readyAt','entered','spendNonce'].map(n=>[n,slot(n)]))};
  const tokenBalanceSlot=artifact('LabToken').storageLayout.storage.find(x=>x.label==='balanceOf').slot;
  const enrollment={account:account.target.toLowerCase(),accountCodehash:await codehash(account),verifier:verifier.target.toLowerCase(),verifierCodehash:vh,profile:await account.profile(),token:token.target.toLowerCase(),tokenCodehash:th,slots,tokenBalanceSlot};
  async function capture(asset=e.ZeroAddress){
   const block=await hre.network.provider.send('eth_getBlockByNumber',['latest',false]),checkpoint={chainId:'31337',blockNumber:BigInt(block.number).toString(),blockHash:block.hash,stateRoot:block.stateRoot,timestamp:BigInt(block.timestamp).toString()};
   const anchor={schema:'Phil.PQ07.TrustedLabAnchor.v1',checkpoint,policy:{maxAgeSeconds:120,minimumBlockNumber:checkpoint.blockNumber},enrollment};
   const accountProof=await hre.network.provider.send('eth_getProof',[account.target,Object.values(slots).map(x=>e.toBeHex(BigInt(x),32)),block.number]);
   const verifierProof=await hre.network.provider.send('eth_getProof',[verifier.target,[],block.number]);
   const tokenSlot=E.hash(['address','uint256'],[account.target,tokenBalanceSlot]),tokenProof=await hre.network.provider.send('eth_getProof',[token.target,[tokenSlot],block.number]);
   const claims={keys:await Promise.all([0,1,2].map(i=>account.keys(i))),epoch:(await account.epoch()).toString(),controlNonce:(await account.controlNonce()).toString(),spendNonce:(await account.spendNonce()).toString(),pendingId:await account.pendingId(),pendingConfig:await account.pendingConfig(),readyAt:(await account.readyAt()).toString(),profile:await account.profile(),verifier:enrollment.verifier,verifierCodehash:vh,token:enrollment.token,tokenCodehash:th,ethBalance:BigInt(accountProof.balance).toString(),tokenBalance:(await token.balanceOf(account.target)).toString()};
   const t=Number(checkpoint.timestamp),request={epoch:claims.epoch,nonce:claims.spendNonce,validAfter:String(t-1),validUntil:String(t+600),asset:asset.toLowerCase(),recipient:recipient.toLowerCase(),amount:'1000',feeRecipient:fee.toLowerCase(),fee:'10',assetGas:'200000',feeGas:'50000'};
   return {anchor,packet:{schema:'Phil.PQ07.ReviewRequest.v1',checkpoint,claims,proofs:{account:accountProof,verifier:verifierProof,token:tokenProof},request},now:t};
  }
  assert.equal(await hre.network.provider.send('eth_chainId',[]),'0x7a69');
  const rpc=(method,args=[])=>hre.network.provider.send(method,args);
  temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'phil-pq10-'));fs.chmodSync(temp,0o700);
  publisher=sph.keygen();const crypto=require('node:crypto');
  const update=anchor=>({anchor,signature:e.hexlify(sph.sign(e.getBytes(S.checkpointDigest(anchor)),publisher.secretKey,{context:e.toUtf8Bytes('Phil.PQ08.Checkpoint.v1')}))});
  const devices=(readOnlySetup?[0,1,2]:[0,2]).map(slot=>({slot,password:crypto.randomBytes(32).toString('hex'),paths:{state:path.join(temp,'state',slot+'.json'),witness:path.join(temp,'witness',slot+'.json')}}));
  let clockFloor=0,closed=false,busy=false,removed=false;
  const clock=()=>Math.max(Math.floor(Date.now()/1000),clockFloor);
  async function fresh(){await rpc('evm_mine');const c=await capture();clockFloor=c.now;return c;}
  const base=await fresh();
  for(const d of devices)await S.create(d.paths,d.password,{secretKey:pairs[d.slot].secretKey,publicKey:pairs[d.slot].publicKey,publisherKey:publisher.publicKey,update:update(base.anchor)},clock());
  // Ephemeral relay EOA: its key never leaves this closure or becomes an output artifact.
  const relay=e.Wallet.createRandom();await(await signer.sendTransaction({to:relay.address,value:e.parseEther('1')})).wait();
  const operations=new Map();
  function get(id){const op=operations.get(id);assert(op,'unknown operation');return op;}
  function snapshot(op){return clone({id:op.id,kind:op.kind,state:op.state,request:op.request,digest:op.digest||null,signers:[...op.signatures.keys()],hash:op.hash||null,display:op.display||null,outcome:op.outcome||null});}
  async function exclusive(fn){assert(!closed,'lab closed');assert(!busy,'another action is in progress');busy=true;try{return await fn();}finally{busy=false;}}
  async function refresh(op){
   const c=await fresh();c.packet.request=clone(op.request);
   if(op.kind==='revoke'){c.packet.schema='Phil.PQ09.RevokeRequest.v1';delete c.packet.proofs.token;for(const k of ['token','tokenCodehash','tokenBalance'])delete c.packet.claims[k];}
   const reviewed=await review(c.packet,c.anchor,clock());
   if(op.digest)assert.equal(reviewed.digest,op.digest,'signed intent changed');
   assert.equal(reviewed.digest,await account[op.kind==='revoke'?'revokeDigest':'transferDigest'](op.request),'contract digest mismatch');
   op.digest=reviewed.digest;op.display=reviewed.display;op.context=reviewed.context;
   return c;
  }
  function mutable(op){assert(!op.hash,'already submitted or submission unresolved');}
  function verifyResponse(op,response,slot){
   assert.equal(response.schema,'Phil.PQ09.SignatureResponse.v1');assert.equal(response.slot,slot);assert.equal(response.account,enrollment.account);assert.equal(response.publicKey,keys[slot]);assert.equal(response.digest,op.digest);assert.equal(response.context,op.context);
   assert(sph.verify(e.getBytes(response.signature),e.getBytes(op.digest),e.getBytes(keys[slot]),{context:e.toUtf8Bytes(op.context)}),'invalid signer response');
  }
  let afterSimulation=null,dropReply=false;
  const api={
   info:()=>({chain:31337,account:enrollment.account,recipient:recipient.toLowerCase(),token:enrollment.token,signerSlots:devices.map(d=>d.slot),limits:'Disposable local lab; shared host and trusted checkpoint publisher; no Ethereum finality.'}),
   list:()=>[...operations.values()].map(snapshot),
   prepare:(kind)=>exclusive(async()=>{
    assert(['eth','token','revoke'].includes(kind),'choose eth, token or revoke');const c=await fresh();let request=c.packet.request;
    if(kind==='token')request.asset=enrollment.token;
    if(kind==='revoke')request=Object.fromEntries(['epoch','nonce','validAfter','validUntil'].map(k=>[k,request[k]]));
    const op={id:String(operations.size+1),kind:kind==='revoke'?'revoke':'transfer',state:'prepared',request:clone(request),signatures:new Map()};operations.set(op.id,op);return snapshot(op);
   }),
   review:id=>exclusive(async()=>{const op=get(id);mutable(op);await refresh(op);if(!op.signatures.size)op.state='reviewed';return snapshot(op);}),
   sign:(id,slot,ask)=>exclusive(async()=>{
    const op=get(id);mutable(op);assert(!op.signatures.has(slot),'duplicate signer');const d=devices.find(d=>d.slot===slot);assert(d,'lab signer must be 0 or 2');
    const c=await refresh(op);await S.updateCheckpoint(d.paths,d.password,update(c.anchor),clock());
    const response=await S[op.kind==='revoke'?'signRevocation':'signTransfer'](d.paths,d.password,c.packet,ask,clock);
    verifyResponse(op,response,slot);op.signatures.set(slot,response.signature);op.state=op.signatures.size===2?'signed':'partially_signed';return snapshot(op);
   }),
   submit:id=>exclusive(async()=>{
    const op=get(id);mutable(op);assert.equal(op.signatures.size,2,'two distinct signatures required');
    assert(![...operations.values()].some(x=>['submission_unknown','submitted','reorged'].includes(x.state)),'resolve previous submission first');
    await refresh(op);
    const entries=[...op.signatures.entries()].sort((a,b)=>a[0]-b[0]);
    const data=account.interface.encodeFunctionData(op.kind==='revoke'?'revokeSpend':'transfer',[op.request,entries.map(x=>x[0]),entries.map(x=>x[1])]);
    const simulation=await rpc('eth_call',[{from:relay.address,to:account.target,data,gas:e.toQuantity(cap)},'latest']);
    if(op.kind==='transfer')assert.equal(account.interface.decodeFunctionResult('transfer',simulation)[0],true,'simulation reports asset failure');
    if(afterSimulation){const hook=afterSimulation;afterSimulation=null;await hook();}
    const raw=await relay.signTransaction({type:0,chainId:31337,nonce:Number(BigInt(await rpc('eth_getTransactionCount',[relay.address,'pending']))),gasLimit:cap,gasPrice:BigInt(await rpc('eth_gasPrice')),to:account.target,data});
    op.hash=e.keccak256(raw);op.data=data;op.state='submission_unknown';
    try{const sent=await rpc('eth_sendRawTransaction',[raw]);if(dropReply){dropReply=false;throw new Error('simulated lost broadcast reply');}assert.equal(sent,op.hash);op.state='submitted';}
    catch(err){op.outcome='Submission uncertain; reconcile the known hash before any retry.';}
    return snapshot(op);
   }),
   reconcile:id=>exclusive(async()=>{
    const op=get(id);assert(op.hash,'not submitted');const r=await rpc('eth_getTransactionReceipt',[op.hash]);
    if(!r){if(op.confirmed){op.state='reorged';op.outcome='Previously observed receipt disappeared. No automatic retry. Revoked signatures may be live again.';}else{op.state='submission_unknown';op.outcome='Receipt not found; inclusion remains unknown.';}return snapshot(op);}
    const b=await rpc('eth_getBlockByNumber',[r.blockNumber,false]);
    if(!b||b.hash!==r.blockHash){op.state='reorged';op.outcome='Receipt is not on the current local chain.';return snapshot(op);}
    const t=await rpc('eth_getTransactionByHash',[op.hash]);assert(t&&t.to.toLowerCase()===enrollment.account&&t.input===op.data,'receipt transaction mismatch');
    if(r.status==='0x0'){op.state='reverted_local';op.outcome='Outer transaction reverted; no wallet operation committed.';}
    else{
     assert.equal(r.status,'0x1');const events=r.logs.filter(l=>l.address.toLowerCase()===enrollment.account).map(l=>{try{return account.interface.parseLog(l);}catch{return null;}}).filter(Boolean);
     const event=events.find(x=>x.name===(op.kind==='revoke'?'SpendRevoked':'TransferResult')&&x.args.digest===op.digest);assert(event,'missing matching wallet result');
     assert.equal((op.kind==='revoke'?event.args.oldNonce:event.args.nonce).toString(),op.request.nonce);
     if(op.kind==='revoke'){assert.equal(event.args.newNonce,BigInt(op.request.nonce)+1n);op.state='confirmed_local';op.outcome='Spending nonce revoked on the local chain; no asset transfer.';}
     else{op.state=event.args.success?'confirmed_local':'confirmed_failed_local';op.outcome=event.args.success?'Asset transfer committed on the local chain.':'Asset transfer failed; spending nonce consumed, no wallet relay fee.';}
    }
    op.confirmed=true;op.outcome+=' This is not Ethereum finality.';return snapshot(op);
   }),
   close:async()=>{assert(!busy,'action in progress');closed=true;pairs.forEach(p=>p.secretKey.fill(0));publisher.secretKey.fill(0);fs.rmSync(temp,{recursive:true,force:true});removed=true;}
  };
  if(readOnlySetup){
   // Confirm the three disposable stores open against their enrolled public keys.
   for(const d of devices){
    const saved=await S.inspect(d.paths,d.password);
    assert.equal(saved.publicKey,keys[d.slot]);
    assert.equal(saved.intents,0);
   }
   // Available only after successful teardown of the disposable signer stores.
   // No operation ID, signature collection, submission or caller-supplied policy.
   async function reviewCustom(type,to,amount){
    assert(closed && removed && !busy,'review unavailable');
    assert(type==='eth'||type==='token');
    assert(typeof to==='string' && /^0x[0-9a-fA-F]{40}$/.test(to));
    const target=e.getAddress(to).toLowerCase();
    assert(![e.ZeroAddress,enrollment.account,enrollment.token].includes(target));
    assert(typeof amount==='string' && /^[1-9][0-9]{0,77}$/.test(amount));
    busy=true;
    try{
     const c=await fresh();
     const request=c.packet.request;
     request.asset=type==='eth'?e.ZeroAddress:enrollment.token;
     request.recipient=target;
     request.amount=amount;
     const checked=await review(c.packet,c.anchor,clock());
     assert.equal(checked.digest,await account.transferDigest(request));
     const {ethBalance,tokenBalance}=c.packet.claims;
     return {account:checked.account,request:checked.request,digest:checked.digest,
      checkpoint:checked.checkpoint,fingerprints:checked.keys.map(key=>e.keccak256(key)),
      ethBalance,tokenBalance,executable:false};
    }finally{busy=false;}
   }
   const {info,list,prepare,review:reviewFixed,close}=api;
   return Object.freeze({info,list,prepare,review:reviewFixed,close,reviewCustom});
  }
  if(testing)api.testing={
   lostReply:()=>{dropReply=true;},
   tokenFailure:()=>{afterSimulation=()=>tx(token,'configure',[1,e.ZeroAddress,'0x']);},
   feeFailure:async()=>{const receiver=await deploy('Receiver');afterSimulation=()=>tx(receiver,'configure',[1,e.ZeroAddress,'0x']);return receiver.target;},
   changeFee:(id,address)=>{const op=get(id);assert.equal(op.state,'prepared');op.request.feeRecipient=address.toLowerCase();},
   resetToken:()=>tx(token,'configure',[0,e.ZeroAddress,'0x']),
   snapshot:()=>rpc('evm_snapshot'),revert:id=>rpc('evm_revert',[id]),
   assertBadResponse:id=>{const op=get(id);verifyResponse(op,{schema:'Phil.PQ09.SignatureResponse.v1',slot:0,account:enrollment.account,publicKey:keys[0],digest:op.digest,context:op.context,signature:'0x'+'00'.repeat(7856)},0);}
  };
  return api;
 }catch(err){pairs.forEach(p=>p.secretKey.fill(0));if(publisher)publisher.secretKey.fill(0);if(temp)fs.rmSync(temp,{recursive:true,force:true});throw err;}
}
module.exports={openLab};
