// PQ-07 proof/review regression plus PQ-08 persistent signer tests.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.join(__dirname,'../pq-01/package.json')),e=req('ethers'),solc=req('solc'),hre=req('hardhat'),E=require('./encoding.cjs'),{review,confirm}=require('./review.cjs');
const S=require('./signer.cjs');
const root=__dirname,cap=16777216n,clone=x=>JSON.parse(JSON.stringify(x)),json=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v,2);
async function main(){
 const sources={};for(const f of ['ControlV6Study.sol','TransferStudy.sol','Adversaries.sol'])sources[f]={content:fs.readFileSync(path.join(root,'../pq-06',f),'utf8')};sources['SLH128sV5Study.sol']={content:fs.readFileSync(path.join(root,'../pq-05/SLH128sV5Study.sol'),'utf8')};
 sources['TransferRevokeStudy.sol']={content:fs.readFileSync(path.join(root,'TransferRevokeStudy.sol'),'utf8')};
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
  const base=await capture(),pass=await review(base.packet,base.anchor,base.now);assert.equal(pass.digest,await account.transferDigest(base.packet.request));
  for(const line of ['Account: '+enrollment.account,'Recipient: '+base.packet.request.recipient,'Amount (raw wei): 1000','Relay fee (wei): 10','Fee beneficiary: '+base.packet.request.feeRecipient,'Pending control change: none','Digest: '+pass.digest,'Signing context: Phil.PQ.Transfer.v1'])assert(pass.display.split('\n').includes(line),'review field '+line);
  const failures=[];async function rejected(name,fn){let error;try{await fn();}catch(err){error=err;}assert(error,name);failures.push({name,reason:error.message});}
  async function mutate(name,fn){const p=clone(base.packet);fn(p);await rejected(name,()=>review(p,base.anchor,base.now));}
  for(const field of ['epoch','controlNonce','spendNonce','readyAt','ethBalance','tokenBalance'])await mutate('RPC claim '+field,p=>p.claims[field]=(BigInt(p.claims[field])+1n).toString());
  for(const field of ['pendingId','pendingConfig','profile','verifierCodehash','tokenCodehash'])await mutate('RPC claim '+field,p=>p.claims[field]=e.id('fake'));
  for(const field of ['verifier','token'])await mutate('RPC claim '+field,p=>p.claims[field]=recipient.toLowerCase());
  await mutate('RPC key substitution',p=>p.claims.keys[0]=e.id('other-key'));
  for(const field of ['chainId','blockNumber','timestamp'])await mutate('checkpoint '+field,p=>p.checkpoint[field]=(BigInt(p.checkpoint[field])+1n).toString());
  for(const field of ['blockHash','stateRoot'])await mutate('checkpoint '+field,p=>p.checkpoint[field]=e.id('other-root'));
  await mutate('changed proof node',p=>{const b=e.getBytes(p.proofs.account.accountProof[0]);b[b.length-1]^=1;p.proofs.account.accountProof[0]=e.hexlify(b);});
  await mutate('missing storage proof',p=>p.proofs.account.storageProof.pop());
  await mutate('duplicated storage proof',p=>p.proofs.account.storageProof[1]=p.proofs.account.storageProof[0]);
  await mutate('claimed proof storage value',p=>p.proofs.account.storageProof[0].value='0x1');
  await mutate('wrong account proof address',p=>p.proofs.account.address=recipient.toLowerCase());
  await mutate('wrong verifier proof',p=>p.proofs.verifier=p.proofs.token);
  await mutate('missing token proof',p=>p.proofs.token.accountProof=[]);
  await mutate('added misleading label',p=>p.request.displayRecipient='Trusted friend');
  await mutate('terminal control characters',p=>p.request.recipient='\u001b[2J'+recipient);
  await mutate('floating amount',p=>p.request.amount=1000);
  await mutate('negative amount',p=>p.request.amount='-1');
  await mutate('noncanonical leading zeros',p=>p.request.amount='01000');
  await mutate('oversized uint',p=>p.request.amount=(1n<<256n).toString());
  await mutate('expired request',p=>{p.request.validAfter=String(base.now-10);p.request.validUntil=String(base.now-1);});
  await mutate('future request',p=>p.request.validAfter=String(base.now+1));
  await mutate('overwide request',p=>p.request.validUntil=String(base.now+3601));
  await mutate('insufficient proven ETH',p=>p.request.amount=e.parseEther('11').toString());
  await mutate('unknown asset',p=>p.request.asset=recipient.toLowerCase());
  await rejected('stale checkpoint clock',()=>review(base.packet,base.anchor,base.now+121));
  await rejected('future checkpoint clock',()=>review(base.packet,base.anchor,base.now-1));
  const rollback=clone(base.anchor);rollback.policy.minimumBlockNumber=(BigInt(rollback.checkpoint.blockNumber)+1n).toString();await rejected('checkpoint below trusted minimum',()=>review(base.packet,rollback,base.now));
  const badBuild=clone(base.anchor);badBuild.enrollment.accountCodehash=e.id('wrong-build');await rejected('enrollment build mismatch',()=>review(base.packet,badBuild,base.now));
  await rejected('confirmation wrong digest',()=>confirm(pass,'APPROVE '+e.id('wrong'),base.now));
  await rejected('confirmation delayed beyond checkpoint age',()=>confirm(pass,'APPROVE '+pass.digest,base.now+121));
  const receipt=confirm(pass,'APPROVE '+pass.digest,base.now);await rejected('confirmation reused',()=>confirm(pass,'APPROVE '+pass.digest,base.now));
  await rejected('fabricated review object',()=>confirm({...pass},'APPROVE '+pass.digest,base.now));
  assert(Object.isFrozen(pass.request));
  // Display/signing consistency: a genuinely changed recipient produces a different visible review/digest.
  const changed=clone(base.packet);changed.request.recipient=fee.toLowerCase();const changedReview=await review(changed,base.anchor,base.now);assert.notEqual(changedReview.digest,pass.digest);assert(changedReview.display.includes('Recipient: '+fee.toLowerCase()));
  fs.writeFileSync(path.join(root,'results/trusted-lab-anchor.json'),json(base.anchor)+'\n');fs.writeFileSync(path.join(root,'results/relay-request.json'),json(base.packet)+'\n');fs.writeFileSync(path.join(root,'results/review-screen.txt'),pass.display+'\n');
  // CLI exercise uses real host clock; records review only, never a private key.
  const spawn=require('node:child_process').spawnSync,cli=path.join(root,'../pq-07/review-cli.cjs'),args=[cli,path.join(root,'results/trusted-lab-anchor.json'),path.join(root,'results/relay-request.json')];
  const ok=spawn(process.execPath,args,{input:'APPROVE '+pass.digest+'\n',encoding:'utf8'});assert.equal(ok.status,0,ok.stderr);assert(ok.stdout.includes('reviewed, not signed or submitted'));
  const no=spawn(process.execPath,args,{input:'NO\n',encoding:'utf8'});assert.equal(no.status,1);assert(!no.stdout.includes('LocalReviewReceipt'));fs.writeFileSync(path.join(root,'results/cli-success.txt'),ok.stdout);
  // Persistent signer lifecycle, all files in a private disposable directory.
  temp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'phil-pq09-'));fs.chmodSync(temp,0o700);
  const crypto=require('node:crypto');publisher=sph.keygen();
  const update=anchor=>({anchor,signature:e.hexlify(sph.sign(e.getBytes(S.checkpointDigest(anchor)),publisher.secretKey,{context:e.toUtf8Bytes('Phil.PQ08.Checkpoint.v1')}))});
  const devices=[0,2].map(slot=>({slot,password:crypto.randomBytes(32).toString('hex'),paths:{state:path.join(temp,'state','signer-'+slot+'.json'),witness:path.join(temp,'witness','signer-'+slot+'.json')}}));
  for(const d of devices)await S.create(d.paths,d.password,{secretKey:pairs[d.slot].secretKey,publicKey:pairs[d.slot].publicKey,publisherKey:publisher.publicKey,update:update(base.anchor)},base.now);
  const persistent=[];
  const d0=devices[0],initialState=fs.readFileSync(d0.paths.state),initialWitness=fs.readFileSync(d0.paths.witness),initialBackup=path.join(temp,'initial-backup.json');
  await S.backup(d0.paths,d0.password,initialBackup);
  async function fails(name,fn){let error;try{await fn();}catch(err){error=err;}assert(error,name);persistent.push({name,result:'refused',reason:error.message});}
  const worker=input=>{const p=spawn(process.execPath,[path.join(root,'worker.cjs')],{input:JSON.stringify(input),encoding:'utf8'});if(p.status!==0)throw new Error('worker refused');return JSON.parse(p.stdout);};
  assert.equal(worker({op:'inspect',...d0}).publicKey,keys[0]);
  await fails('wrong restoration password',()=>S.inspect(d0.paths,'incorrect-but-long-enough-password'));
  const forged=update(base.anchor);forged.signature='0x'+Buffer.alloc(7856).toString('hex');await fails('unauthorized checkpoint signature',()=>S.updateCheckpoint(d0.paths,d0.password,forged,base.now));
  const conflicting=clone(base.anchor);conflicting.checkpoint.blockHash=e.id('same-height-fork');await fails('signed same-height checkpoint conflict',()=>S.updateCheckpoint(d0.paths,d0.password,update(conflicting),base.now));
  const altered=clone(base.anchor);altered.enrollment.account=recipient.toLowerCase();await fails('publisher cannot change pinned enrollment',()=>S.updateCheckpoint(d0.paths,d0.password,update(altered),base.now));
  const stateBeforeDecline=fs.readFileSync(d0.paths.state);await fails('local user declines signing',()=>S.signTransfer(d0.paths,d0.password,base.packet,async()=> 'NO',()=>base.now));assert(fs.readFileSync(d0.paths.state).equals(stateBeforeDecline));
  await fails('interruption after durable intent',async()=>worker({op:'sign',...d0,packet:base.packet,now:base.now,fault:'after-intent'}));assert.equal((await S.inspect(d0.paths,d0.password)).revision,1);assert.equal((await S.inspect(d0.paths,d0.password)).intents,1);
  const alternate=clone(base.packet);alternate.request.recipient=fee.toLowerCase();
  await fails('conflicting spend after restart',async()=>worker({op:'sign',...d0,packet:alternate,now:base.now}));
  await fails('interruption after durable signature response',async()=>worker({op:'sign',...d0,packet:base.packet,now:base.now,fault:'after-response'}));assert.equal((await S.inspect(d0.paths,d0.password)).revision,2);
  const recovered=worker({op:'sign',...d0,packet:base.packet,now:base.now});const repeated=worker({op:'sign',...d0,packet:base.packet,now:base.now});assert.equal(recovered.signature,repeated.signature);
  persistent.push({name:'fresh process resumes exact durable response',result:'passed'});
  // State-only rollback is detected against the separately retained current witness.
  const currentState=fs.readFileSync(d0.paths.state),currentWitness=fs.readFileSync(d0.paths.witness);
  fs.writeFileSync(d0.paths.state,initialState);await fails('old encrypted state with current witness',()=>S.inspect(d0.paths,d0.password));
  fs.writeFileSync(d0.paths.witness,initialWitness);assert.equal((await S.inspect(d0.paths,d0.password)).revision,0);
  persistent.push({name:'paired state+witness rollback negative control',result:'NOT detected; independent witness integrity is required'});
  fs.writeFileSync(d0.paths.state,currentState);fs.writeFileSync(d0.paths.witness,currentWitness);
  const latestBackup=path.join(temp,'latest-backup.json');await S.backup(d0.paths,d0.password,latestBackup);
  fs.unlinkSync(d0.paths.state);await fails('stale backup cannot restore against current witness',()=>S.restore(d0.paths,d0.password,initialBackup));
  const corrupt=JSON.parse(fs.readFileSync(latestBackup));corrupt.tag=(corrupt.tag[0]==='0'?'1':'0')+corrupt.tag.slice(1);const corruptedBackup=path.join(temp,'corrupt.json');fs.writeFileSync(corruptedBackup,JSON.stringify(corrupt));
  await fails('corrupted encrypted backup',()=>S.restore(d0.paths,d0.password,corruptedBackup));
  await S.restore(d0.paths,d0.password,latestBackup);assert.equal((await S.inspect(d0.paths,d0.password)).publicKey,keys[0]);
  const staleLock=d0.paths.state+'.lock';fs.writeFileSync(staleLock,'simulated interrupted process',{mode:0o600});await fails('stale lock is not automatically removed',()=>S.inspect(d0.paths,d0.password));fs.unlinkSync(staleLock);
  // Simulate failure between writing state and advancing the witness: fail closed.
  fs.writeFileSync(d0.paths.witness,initialWitness);await fails('incomplete two-file commit',()=>S.inspect(d0.paths,d0.password));fs.writeFileSync(d0.paths.witness,currentWitness);
  assert.equal(fs.statSync(d0.paths.state).mode&0o777,0o600);assert.equal(fs.statSync(d0.paths.witness).mode&0o777,0o600);
  // Two persistent signers have issued a withheld transfer at nonce 0.
  const withheld=[recovered,worker({op:'sign',...devices[1],packet:base.packet,now:base.now})];
  const revokePacket=clone(base.packet);revokePacket.schema='Phil.PQ09.RevokeRequest.v1';delete revokePacket.proofs.token;for(const k of ['token','tokenCodehash','tokenBalance'])delete revokePacket.claims[k];revokePacket.request=Object.fromEntries(['epoch','nonce','validAfter','validUntil'].map(k=>[k,base.packet.request[k]]));
  const revReview=await review(revokePacket,base.anchor,base.now);assert.equal(revReview.digest,await account.revokeDigest(revokePacket.request));
  fs.writeFileSync(path.join(root,'results/revocation-review.txt'),revReview.display+'\n');
  fs.writeFileSync(path.join(root,'results/revocation-vector.json'),json({environment:{chain:31337,account:account.target,profile:enrollment.profile,keys},request:revokePacket.request,...E.revoke({chain:31337,account:account.target,profile:enrollment.profile,keys},revokePacket.request)})+'\n');
  const badRevoke=clone(revokePacket);badRevoke.request.recipient=recipient;await fails('revocation cannot hide a transfer recipient',()=>review(badRevoke,base.anchor,base.now));
  await fails('transfer API refuses revocation schema',()=>S.signTransfer(d0.paths,d0.password,revokePacket,async(_v,d)=>'APPROVE '+d,()=>base.now));
  await fails('revocation API refuses transfer schema',()=>S.signRevocation(d0.paths,d0.password,base.packet,async(_v,d)=>'APPROVE '+d,()=>base.now));
  const revResponses=devices.map(d=>worker({op:'revoke',...d,packet:revokePacket,now:base.now}));
  const renewed=clone(revokePacket);renewed.request.validUntil=String(BigInt(renewed.request.validUntil)-1n);
  await fails('cached transfer not reissued after revocation intent',async()=>worker({op:'sign',...d0,packet:base.packet,now:base.now}));
  const renewedResponse=worker({op:'revoke',...d0,packet:renewed,now:base.now});assert.notEqual(renewedResponse.digest,revResponses[0].digest);
  await fails('transfer conflict still refused after revocation signatures',async()=>worker({op:'sign',...d0,packet:alternate,now:base.now}));
  const beforeEth=BigInt(await hre.network.provider.send('eth_getBalance',[account.target,'latest'])),beforeControl=await account.controlNonce();
  const revReceipt=await tx(account,'revokeSpend',[revokePacket.request,[0,2],revResponses.map(x=>x.signature)]);
  assert.equal(await account.spendNonce(),1n);assert.equal(await account.controlNonce(),beforeControl);assert.equal(await account.pendingId(),e.ZeroHash);
  assert.equal(BigInt(await hre.network.provider.send('eth_getBalance',[account.target,'latest'])),beforeEth);
  await fails('withheld real transfer rejected after revocation',()=>account.transfer.staticCall(base.packet.request,[0,2],withheld.map(x=>x.signature),{gasLimit:cap}));
  const refreshed=await capture();for(const d of devices)await S.updateCheckpoint(d.paths,d.password,update(refreshed.anchor),refreshed.now);
  await fails('signer rejects old proof after confirmed revocation',async()=>worker({op:'sign',...d0,packet:base.packet,now:refreshed.now}));
  const revocation={gas:Number(revReceipt.gasUsed),oldNonce:'0',newNonce:'1',withheld_transfer_rejected:true,fee:'0',renewed_revocation_window_allowed:true};
  const signed=[];
  async function reviewedTransfer(bundle){const v=await review(bundle.packet,bundle.anchor,bundle.now),approved=confirm(v,'APPROVE '+v.digest,bundle.now);assert.equal(approved.digest,await account.transferDigest(v.request));
   const sigs=[];
   for(const d of devices){await S.updateCheckpoint(d.paths,d.password,update(bundle.anchor),bundle.now);const response=worker({op:'sign',...d,packet:bundle.packet,now:bundle.now});assert.equal(response.digest,approved.digest);assert.equal(response.slot,d.slot);assert(sph.verify(e.getBytes(response.signature),e.getBytes(approved.digest),pairs[d.slot].publicKey,{context:e.toUtf8Bytes(approved.context)}));sigs.push(response.signature);} 
   const args=[v.request,[0,2],sigs];assert.equal(await account.transfer.staticCall(...args,{gasLimit:cap}),true);const before=BigInt(await hre.network.provider.send('eth_getBalance',[recipient,'latest'])),beforeToken=await token.balanceOf(recipient),beforeFee=BigInt(await hre.network.provider.send('eth_getBalance',[fee,'latest']));
   const r=await tx(account,'transfer',args),event=r.logs.map(x=>{try{return account.interface.parseLog(x);}catch{return null;}}).find(x=>x?.name==='TransferResult');assert(event&&event.args.success===true);assert.equal(event.args.digest,v.digest);
   assert.equal(BigInt(await hre.network.provider.send('eth_getBalance',[fee,'latest'])),beforeFee+BigInt(v.request.fee));
   if(v.request.asset===e.ZeroAddress)assert.equal(BigInt(await hre.network.provider.send('eth_getBalance',[recipient,'latest'])),before+BigInt(v.request.amount));else assert.equal(await token.balanceOf(recipient),beforeToken+BigInt(v.request.amount));
   fs.writeFileSync(path.join(root,'results/review-screen-'+(v.request.asset===e.ZeroAddress?'eth':'erc20')+'.txt'),v.display+'\n');
   signed.push({asset:v.request.asset,digest:v.digest,gas:Number(r.gasUsed)});return args;}
  const first=await reviewedTransfer(refreshed),fresh=await capture();
  // Fresh anchor rejects old root; fresh proofs reject the old spending nonce.
  await rejected('old proof under refreshed anchor',()=>review(base.packet,fresh.anchor,fresh.now));
  const staleRequest=clone(fresh.packet);staleRequest.request=base.packet.request;await rejected('spent nonce with fresh proof',()=>review(staleRequest,fresh.anchor,fresh.now));
  let replay=false;try{await account.transfer.staticCall(...first,{gasLimit:cap});}catch(err){replay=err.reason==='spend sequence';}assert(replay);
  const tokenBundle=await capture(token.target);await reviewedTransfer(tokenBundle);
  await fails('signed lower checkpoint after advancement',()=>S.updateCheckpoint(d0.paths,d0.password,update(base.anchor),tokenBundle.now));
  const finalBackup=path.join(temp,'final-backup.json');const finalIntentCount=(await S.inspect(d0.paths,d0.password)).intents;await S.backup(d0.paths,d0.password,finalBackup);fs.unlinkSync(d0.paths.state);await S.restore(d0.paths,d0.password,finalBackup);assert.equal((await S.inspect(d0.paths,d0.password)).intents,finalIntentCount);
  persistent.push({name:'latest backup preserves transfer and revocation history',result:'passed'});
  // Authenticated new state can still forbid approval (freeze), not just expose inconsistent claims.
  const snapshot=await hre.network.provider.send('evm_snapshot');
  await hre.network.provider.send('hardhat_setStorageAt',[account.target,e.toBeHex(BigInt(slots.pendingId),32),e.id('pending-test')]);await hre.network.provider.send('evm_mine');
  const frozen=await capture();await rejected('valid proof of frozen state',()=>review(frozen.packet,frozen.anchor,frozen.now));const frozenRev=clone(frozen.packet);frozenRev.schema='Phil.PQ09.RevokeRequest.v1';delete frozenRev.proofs.token;for(const k of ['token','tokenCodehash','tokenBalance'])delete frozenRev.claims[k];frozenRev.request=Object.fromEntries(['epoch','nonce','validAfter','validUntil'].map(k=>[k,frozen.packet.request[k]]));const frozenReview=await review(frozenRev,frozen.anchor,frozen.now);assert.equal(frozenReview.context,'Phil.PQ.SpendRevoke.v1');await hre.network.provider.send('evm_revert',[snapshot]);
  const checkpoint=await hre.network.provider.send('evm_snapshot');
  const runtime=await provider.getCode(verifier.target);await hre.network.provider.send('hardhat_setCode',[verifier.target,runtime+'00']);await hre.network.provider.send('evm_mine');
  const changedCode=await capture();await rejected('valid proof of changed verifier code',()=>review(changedCode.packet,changedCode.anchor,changedCode.now));await hre.network.provider.send('evm_revert',[checkpoint]);
  const results={date:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago'}).format(new Date()),rejections:failures,persistent_tests:persistent,revocation,confirmed_receipt:receipt,real_reviewed_transfers:signed,cli:{accept:true,refuse:true},storage_layout:slots,proof_library:'@ethereumjs/trie 6.2.1',source_hashes:Object.fromEntries(Object.entries(sources).map(([n,v])=>[n,e.sha256(Buffer.from(v.content))])),trust_boundary:'Trusted enrollment and checkpoint supplied separately by local harness; no consensus/light-client or physical-isolation validation',statement:'All claims derived from account/storage proofs; receipt alone is not a signature'};
  fs.writeFileSync(path.join(root,'results/pq09.json'),json(results)+'\n');console.log(json({rejections:failures.length,persistent_tests:persistent,revocation,real_reviewed_transfers:signed,cli:results.cli}));
 }finally{pairs.forEach(p=>p.secretKey.fill(0));if(publisher)publisher.secretKey.fill(0);if(temp)fs.rmSync(temp,{recursive:true,force:true});}
}
main().catch(err=>{console.error(err);process.exitCode=1;});
