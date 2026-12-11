// Disposable single-process lab coordinator. No production or external RPC support.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.join(__dirname,'../pq-01/package.json')),e=req('ethers'),solc=req('solc'),E=require('../pq-09/encoding.cjs'),{review}=require('../pq-16/review.cjs');
const S=require('./signer.cjs'),J=require('./journal.cjs'),D=require('../pq-16/storage.cjs'),Records=require('../pq-16/records.cjs');
const root=__dirname,cap=16777216n,clone=x=>JSON.parse(JSON.stringify(x)),json=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v,2);
async function openLab({testing=false,directory,rpc,createPassword}={}){
 const creating=!!createPassword,metaFile=path.join(directory,'metadata.json'),vaultFile=path.join(directory,'keys.json');
 const saved=creating?null:D.read(metaFile);if(saved)assert.equal(saved.schema,'Phil.PQ16.Session.v1','PQ-16 requires a new session; legacy formats are not auto-migrated');let password=null,secrets=null;
 const sources={};for(const f of ['ControlV6Study.sol','TransferStudy.sol','Adversaries.sol'])sources[f]={content:fs.readFileSync(path.join(root,'../pq-06',f),'utf8')};sources['SLH128sV5Study.sol']={content:fs.readFileSync(path.join(root,'../pq-05/SLH128sV5Study.sol'),'utf8')};
 sources['TransferRevokeStudy.sol']={content:fs.readFileSync(path.join(root,'../pq-09/TransferRevokeStudy.sol'),'utf8')};
 const compiled=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{viaIR:true,optimizer:{enabled:true,runs:200},evmVersion:'cancun',outputSelection:{'*':{'*':['abi','evm.bytecode.object','storageLayout']}}}})));
 assert(!(compiled.errors||[]).some(x=>x.severity==='error'),json(compiled.errors));const artifact=n=>Object.values(compiled.contracts).map(x=>x[n]).find(Boolean);
 const provider=new e.BrowserProvider({request:({method,params})=>rpc(method,params||[])}),signer=await provider.getSigner(),from=await signer.getAddress(),recipient=await(await provider.getSigner(1)).getAddress(),fee=await(await provider.getSigner(2)).getAddress();
 async function deploy(n,args=[]){const a=artifact(n),c=await new e.ContractFactory(a.abi,a.evm.bytecode.object,signer).deploy(...args);await c.waitForDeployment();return c;}
 async function tx(c,m,args){const hash=await rpc('eth_sendTransaction',[{from,to:c.target,data:c.interface.encodeFunctionData(m,args),gas:e.toQuantity(cap)}]);const r=await rpc('eth_getTransactionReceipt',[hash]);assert.equal(r.status,'0x1');return r;}
 const sph=(await import(req.resolve('@noble/post-quantum/slh-dsa.js'))).slh_dsa_sha2_128s,pairs=creating?Array.from({length:3},()=>sph.keygen()):[];
 let temp,publisher;
 try{
  let token,verifier,vh,th,keys,account,slots,tokenBalanceSlot,enrollment;
  const codehash=async c=>e.keccak256(await provider.getCode(c.target));
  if(creating){
  token=await deploy('LabToken');verifier=await deploy('SLH128sV5Study');vh=await codehash(verifier);th=await codehash(token);keys=pairs.map(p=>e.hexlify(p.publicKey));
  account=await deploy('TransferRevokeStudy',[verifier.target,vh,keys,token.target,th]);await(await signer.sendTransaction({to:account.target,value:e.parseEther('10')})).wait();await tx(token,'mint',[account.target,1000000]);
  const storage=artifact('TransferRevokeStudy').storageLayout.storage,slot=label=>{const x=storage.find(x=>x.label===label);assert(x&&x.offset===0);return x.slot;},keySlot=BigInt(slot('keys'));
  slots={key0:keySlot.toString(),key1:(keySlot+1n).toString(),key2:(keySlot+2n).toString(),...Object.fromEntries(['epoch','controlNonce','pendingId','pendingConfig','readyAt','entered','spendNonce'].map(n=>[n,slot(n)]))};
  tokenBalanceSlot=artifact('LabToken').storageLayout.storage.find(x=>x.label==='balanceOf').slot;
  enrollment={account:account.target.toLowerCase(),accountCodehash:await codehash(account),verifier:verifier.target.toLowerCase(),verifierCodehash:vh,profile:await account.profile(),token:token.target.toLowerCase(),tokenCodehash:th,slots,tokenBalanceSlot};
  }else{
   enrollment=saved.enrollment;keys=saved.keys;slots=enrollment.slots;tokenBalanceSlot=enrollment.tokenBalanceSlot;
   token=new e.Contract(enrollment.token,artifact('LabToken').abi,signer);verifier=new e.Contract(enrollment.verifier,artifact('SLH128sV5Study').abi,signer);account=new e.Contract(enrollment.account,artifact('TransferRevokeStudy').abi,signer);
   vh=enrollment.verifierCodehash;th=enrollment.tokenCodehash;
   assert.equal(await codehash(account),enrollment.accountCodehash,'account changed');assert.equal(await codehash(token),th);assert.equal(await codehash(verifier),vh);
   assert.equal((await rpc('eth_getBlockByNumber',['0x0',false])).hash,saved.trusted.genesisHash,'chain changed');
  }
  async function capture(asset=e.ZeroAddress){
   const block=await rpc('eth_getBlockByNumber',['latest',false]),checkpoint={chainId:'31337',blockNumber:BigInt(block.number).toString(),blockHash:block.hash,stateRoot:block.stateRoot,timestamp:BigInt(block.timestamp).toString()};
   const anchor={schema:'Phil.PQ07.TrustedLabAnchor.v1',checkpoint,policy:{maxAgeSeconds:120,minimumBlockNumber:checkpoint.blockNumber},enrollment};
   const accountProof=await rpc('eth_getProof',[account.target,Object.values(slots).map(x=>e.toBeHex(BigInt(x),32)),block.number]);
   const verifierProof=await rpc('eth_getProof',[verifier.target,[],block.number]);
   const tokenSlot=E.hash(['address','uint256'],[account.target,tokenBalanceSlot]),tokenProof=await rpc('eth_getProof',[token.target,[tokenSlot],block.number]);
   const claims={keys:await Promise.all([0,1,2].map(i=>account.keys(i))),epoch:(await account.epoch()).toString(),controlNonce:(await account.controlNonce()).toString(),spendNonce:(await account.spendNonce()).toString(),pendingId:await account.pendingId(),pendingConfig:await account.pendingConfig(),readyAt:(await account.readyAt()).toString(),profile:await account.profile(),verifier:enrollment.verifier,verifierCodehash:vh,token:enrollment.token,tokenCodehash:th,ethBalance:BigInt(accountProof.balance).toString(),tokenBalance:(await token.balanceOf(account.target)).toString()};
   const t=Number(checkpoint.timestamp),request={epoch:claims.epoch,nonce:claims.spendNonce,validAfter:String(t-1),validUntil:String(t+600),asset:asset.toLowerCase(),recipient:recipient.toLowerCase(),amount:'1000',feeRecipient:fee.toLowerCase(),fee:'10',assetGas:'200000',feeGas:'50000'};
   return {anchor,packet:{schema:'Phil.PQ07.ReviewRequest.v1',checkpoint,claims,proofs:{account:accountProof,verifier:verifierProof,token:tokenProof},request},now:t};
  }
  assert.equal(await rpc('eth_chainId',[]),'0x7a69');
  temp=path.join(directory,'signers');fs.mkdirSync(temp,{recursive:true,mode:0o700});
  const crypto=require('node:crypto');let relay=null,devices=[],clockFloor=0,closed=false,busy=false;
  const clock=()=>Math.max(Math.floor(Date.now()/1000),clockFloor);
  async function fresh(){await rpc('evm_mine');const c=await capture();clockFloor=c.now;return c;}
  const update=anchor=>({anchor,signature:e.hexlify(sph.sign(e.getBytes(S.checkpointDigest(anchor)),publisher.secretKey,{context:e.toUtf8Bytes('Phil.PQ08.Checkpoint.v1')}))});
  const journalDir=path.join(directory,'journal');fs.mkdirSync(journalDir,{recursive:true,mode:0o700});
  let trusted=saved?.trusted,sessionId=saved?.sessionId;const operations=new Map(),records=Records.open(directory);
  if(saved){assert.equal(trusted.account,enrollment.account);assert.equal(trusted.accountCodehash,enrollment.accountCodehash);assert.equal(trusted.chainId,'31337');assert.deepEqual(trusted.abi,artifact('TransferRevokeStudy').abi,'verification ABI changed');}
  const devicePaths=slot=>({state:path.join(temp,'state',slot+'.json'),witness:path.join(temp,'witness',slot+'.json')});
  function forget(){password=null;secrets=null;relay=null;devices=[];if(publisher?.secretKey)publisher.secretKey.fill(0);publisher=null;operations.clear();}
  function save(){assert(secrets&&password,'signers locked');records.save(operations,password,enrollment,sessionId);}
  if(creating){
   assert(!fs.existsSync(vaultFile)&&!fs.existsSync(metaFile),'session already exists');
   publisher=sph.keygen();relay=e.Wallet.createRandom();password=createPassword;
   devices=[0,2].map(slot=>({slot,password:crypto.randomBytes(32).toString('hex'),paths:devicePaths(slot)}));const base=await fresh();
   for(const d of devices)await S.create(d.paths,d.password,{secretKey:pairs[d.slot].secretKey,publicKey:pairs[d.slot].publicKey,publisherKey:publisher.publicKey,update:update(base.anchor)},clock());
   await(await signer.sendTransaction({to:relay.address,value:e.parseEther('1')})).wait();
   trusted={chainId:'31337',genesisHash:(await rpc('eth_getBlockByNumber',['0x0',false])).hash,account:enrollment.account,accountCodehash:enrollment.accountCodehash,relay:relay.address.toLowerCase(),abi:artifact('TransferRevokeStudy').abi};
   secrets={publisherSecret:e.hexlify(publisher.secretKey),publisherPublic:e.hexlify(publisher.publicKey),relayKey:relay.privateKey,devices:devices.map(d=>({slot:d.slot,password:d.password}))};
   sessionId=crypto.randomBytes(32).toString('hex');D.atomic(vaultFile,D.seal({schema:'Phil.PQ16.KeyMaterial.v1',sessionId,enrollment,secrets},password));save();D.atomic(metaFile,{schema:'Phil.PQ16.Session.v1',sessionId,enrollment,keys,trusted});pairs.forEach(p=>p.secretKey.fill(0));createPassword=null;forget();
  }
  async function unlock(pass){
   assert(!secrets,'already unlocked');const state=D.unseal(D.read(vaultFile),pass);assert.equal(state.schema,'Phil.PQ16.KeyMaterial.v1');assert.equal(state.sessionId,sessionId);assert.deepEqual(state.enrollment,enrollment);
   try{
    password=pass;secrets=state.secrets;relay=new e.Wallet(secrets.relayKey);assert.equal(relay.address.toLowerCase(),trusted.relay);
    publisher={secretKey:e.getBytes(secrets.publisherSecret),publicKey:e.getBytes(secrets.publisherPublic)};devices=secrets.devices.map(d=>({...d,paths:devicePaths(d.slot)}));assert.deepEqual(devices.map(d=>d.slot),[0,2]);
    for(const d of devices)assert.equal((await S.inspect(d.paths,d.password)).publicKey,keys[d.slot]);
    for(const stored of records.load(pass,enrollment,sessionId)){assert(/^[1-9][0-9]*$/.test(stored.id)&&!operations.has(stored.id));const op={...stored,signatures:new Map(stored.signatures)};for(const [slot,signature]of op.signatures)verifyResponse(op,{schema:'Phil.PQ09.SignatureResponse.v1',slot,account:enrollment.account,publicKey:keys[slot],digest:op.digest,context:op.context,signature},slot);operations.set(op.id,op);}
    for(const file of fs.readdirSync(journalDir).filter(f=>/^[1-9][0-9]*\.json$/.test(f))){const id=file.slice(0,-5),op=get(id),journal=path.join(journalDir,file),record=J.read(journal,trusted);assert.deepEqual(record.request,op.request);assert.equal(record.digest,op.digest);op.journal=journal;op.hash=record.hash;op.data=record.data;op.state=(await J.reconcile(journal,trusted,rpc)).state;}
    for(const op of operations.values())if(op.hash)assert(fs.existsSync(path.join(journalDir,op.id+'.json')),'missing submission journal');
    save();return {unlocked:true};
   }catch(err){forget();throw err;}
  }
  function get(id){const op=operations.get(id);assert(op,'unknown operation');return op;}
  function snapshot(op){return clone({id:op.id,kind:op.kind,state:op.state,request:op.request,digest:op.digest||null,signers:op.approvedSlots||[...op.signatures.keys()],hash:op.hash||null,journal:op.journal||null,display:op.display||null,outcome:op.outcome||null});}
  async function exclusive(fn){assert(!closed,'lab closed');assert(!busy,'another action is in progress');assert(secrets,'signers locked');busy=true;try{return await fn();}finally{try{save();}catch(err){forget();throw err;}finally{busy=false;}}}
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
  let afterSimulation=null,dropReply=false,interruptBeforeSend=false,crashAfterJournal=false;
  const api={
   unlock:async pass=>{assert(!busy,'action in progress');busy=true;try{return await unlock(pass);}finally{busy=false;}},
   lock:async()=>{assert(!busy,'action in progress');if(secrets)save();forget();return {locked:true};},
   info:()=>({locked:!secrets,chain:31337,account:enrollment.account,recipient:recipient.toLowerCase(),token:enrollment.token,signerSlots:[0,2],limits:'Disposable local lab; both signers and checkpoint publisher controlled by this coordinator; no independent trust or Ethereum finality.'}),
   list:()=>{assert(!busy,'action in progress');assert(secrets,'signers locked');return [...operations.values()].map(snapshot);},
   prepare:(kind)=>exclusive(async()=>{
    assert(operations.size<Records.MAX_OPERATIONS,'operation count limit');assert(['eth','token','revoke'].includes(kind),'choose eth, token or revoke');const c=await fresh();let request=c.packet.request;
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
    op.journal=path.join(journalDir,op.id+'.json');
    J.prepare(op.journal,{raw,method:op.kind==='revoke'?'revokeSpend':'transfer',request:op.request,digest:op.digest},trusted);
    if(crashAfterJournal)process.exit(24); // Explicit test-only crash boundary, before coordinator save.
    op.hash=e.keccak256(raw);op.data=data;op.state='submission_unknown';save();
    if(interruptBeforeSend){interruptBeforeSend=false;throw new Error('simulated interruption after durable journal, before broadcast');}
    try{const sent=await rpc('eth_sendRawTransaction',[raw]);if(dropReply){dropReply=false;throw new Error('simulated lost broadcast reply');}assert.equal(sent,op.hash);op.state='submitted';}
    catch(err){op.outcome='Submission uncertain; reconcile the known hash before any retry.';}
    return snapshot(op);
   }),
   reconcile:id=>exclusive(async()=>{const op=get(id);assert(op.journal,'not submitted');const result=await J.reconcile(op.journal,trusted,rpc);op.state=result.state;op.outcome='Observed local chain status; not Ethereum finality.';return snapshot(op);}),
   rebroadcast:(id,approval)=>exclusive(async()=>{const op=get(id);assert(op.journal,'not submitted');const result=await J.broadcast(op.journal,trusted,rpc,approval);op.state=result.state;return snapshot(op);}),
   close:async()=>{assert(!busy,'action in progress');if(secrets)save();forget();closed=true;}
  };
  if(testing)api.testing={
   rpc,trusted:clone(trusted),journalDir,capture:async()=>{const c=await fresh();return {...c,update:update(c.anchor)};},signerPaths:slot=>devicePaths(slot),crashAfterJournal:()=>{crashAfterJournal=true;},interruptBeforeSend:()=>{interruptBeforeSend=true;},
   lostReply:()=>{dropReply=true;},
   tokenFailure:()=>{afterSimulation=()=>tx(token,'configure',[1,e.ZeroAddress,'0x']);},
   feeFailure:async()=>{const receiver=await deploy('Receiver');afterSimulation=()=>tx(receiver,'configure',[1,e.ZeroAddress,'0x']);return receiver.target;},
   changeFee:(id,address)=>{const op=get(id);assert.equal(op.state,'prepared');op.request.feeRecipient=address.toLowerCase();},
   resetToken:()=>tx(token,'configure',[0,e.ZeroAddress,'0x']),
   snapshot:()=>rpc('evm_snapshot'),revert:id=>rpc('evm_revert',[id]),
   assertBadResponse:id=>{const op=get(id);verifyResponse(op,{schema:'Phil.PQ09.SignatureResponse.v1',slot:0,account:enrollment.account,publicKey:keys[0],digest:op.digest,context:op.context,signature:'0x'+'00'.repeat(7856)},0);}
  };
  return api;
 }catch(err){pairs.forEach(p=>p.secretKey.fill(0));if(publisher)publisher.secretKey.fill(0);throw err;}
}
module.exports={openLab};
