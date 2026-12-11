// Submission recovery only. Raw signed transactions are broadcast-capable artifacts.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.join(__dirname,'../pq-01/package.json')),e=req('ethers');
const schema='Phil.PQ11.SubmissionJournal.v1',max=2*1024*1024;
const copy=x=>JSON.parse(JSON.stringify(x));
function validate(r,trusted){
 assert.equal(r.schema,schema);assert.deepEqual(r.binding,trusted,'trusted lab binding mismatch');
 assert(['transfer','revokeSpend'].includes(r.method));assert(/^0x[0-9a-f]{64}$/.test(r.digest));
 const tx=e.Transaction.from(r.raw);assert(tx.isSigned(),'unsigned transaction');assert.equal(e.keccak256(r.raw),r.hash);assert.equal(tx.hash,r.hash);
 assert.equal(tx.chainId,31337n);assert.equal(tx.to.toLowerCase(),trusted.account);assert.equal(tx.from.toLowerCase(),trusted.relay);assert.equal(tx.value,0n);assert.equal(tx.type,0);assert.equal(tx.gasLimit,16777216n);
 assert.equal(tx.data,r.data,'transaction payload mismatch');
 const iface=new e.Interface(trusted.abi),decoded=iface.decodeFunctionData(r.method,r.data),frag=iface.getFunction(r.method);
 assert.deepEqual(Object.fromEntries(frag.inputs[0].components.map((x,i)=>[x.name,typeof decoded[0][i]==='bigint'?decoded[0][i].toString():decoded[0][i].toLowerCase()])),r.request,'request differs from signed calldata');
 assert(['submission_unknown','submitted','confirmed_local','confirmed_failed_local','reverted_local','reorged'].includes(r.state));
 assert(typeof r.observed==='boolean');return r;
}
function read(file,trusted){const st=fs.lstatSync(file);assert(st.isFile()&&!st.isSymbolicLink()&&st.size<=max,'journal type/size');return validate(JSON.parse(fs.readFileSync(file,'utf8')),trusted);}
function write(file,r,trusted,{create=false}={}){
 validate(r,trusted);const bytes=Buffer.from(JSON.stringify(r));assert(bytes.length<=max);const dir=path.dirname(file);fs.mkdirSync(dir,{recursive:true,mode:0o700});
 let lock,fd,tmp;try{
  lock=fs.openSync(file+'.lock','wx',0o600);
  if(create)assert(!fs.existsSync(file),'journal already exists');else assert(fs.existsSync(file),'journal missing');
  tmp=file+'.tmp-'+crypto.randomBytes(12).toString('hex');fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
  fs.renameSync(tmp,file);tmp=undefined;const d=fs.openSync(dir,'r');try{fs.fsyncSync(d);}finally{fs.closeSync(d);}
 }finally{if(fd!==undefined)fs.closeSync(fd);if(tmp)fs.rmSync(tmp,{force:true});if(lock!==undefined){fs.closeSync(lock);fs.unlinkSync(file+'.lock');}}
}
function prepare(file,{raw,method,request,digest},trusted){const tx=e.Transaction.from(raw);const r={schema,binding:copy(trusted),raw,hash:e.keccak256(raw),data:tx.data,method,request:copy(request),digest,state:'submission_unknown',observed:false,receipt:null};write(file,r,trusted,{create:true});return publicView(r);}
function publicView(r){return copy({hash:r.hash,state:r.state,method:r.method,request:r.request,digest:r.digest,receipt:r.receipt});}
async function identity(rpc,trusted){
 assert.equal(BigInt(await rpc('eth_chainId',[])),31337n,'wrong chain');
 const genesis=await rpc('eth_getBlockByNumber',['0x0',false]);assert.equal(genesis.hash,trusted.genesisHash,'different chain instance');
 assert.equal(e.keccak256(await rpc('eth_getCode',[trusted.account,'latest'])),trusted.accountCodehash,'account deployment changed');
}
async function reconcileUnlocked(file,trusted,rpc){
 const r=read(file,trusted);await identity(rpc,trusted);const receipt=await rpc('eth_getTransactionReceipt',[r.hash]);
 if(!receipt){r.state=r.observed?'reorged':'submission_unknown';r.receipt=null;}
 else{
  assert.equal(receipt.transactionHash,r.hash);const block=await rpc('eth_getBlockByNumber',[receipt.blockNumber,false]);
  if(!block||block.hash!==receipt.blockHash){r.state='reorged';r.receipt=null;}
  else{
   const tx=await rpc('eth_getTransactionByHash',[r.hash]);assert(tx&&tx.hash===r.hash&&tx.to.toLowerCase()===trusted.account&&tx.input===r.data,'receipt transaction mismatch');
   const iface=new e.Interface(trusted.abi);
   // Verify the stored display digest against the contract at the receipt block.
   const method=r.method==='transfer'?'transferDigest':'revokeDigest';
   const returned=await rpc('eth_call',[{to:trusted.account,data:iface.encodeFunctionData(method,[r.request])},receipt.blockNumber]);assert.equal(iface.decodeFunctionResult(method,returned)[0],r.digest,'digest mismatch');
   if(BigInt(receipt.status)===0n)r.state='reverted_local';
   else{
    assert.equal(BigInt(receipt.status),1n);const name=r.method==='transfer'?'TransferResult':'SpendRevoked';
    const events=receipt.logs.filter(l=>l.address.toLowerCase()===trusted.account).map(l=>{try{return iface.parseLog(l);}catch{return null;}}).filter(x=>x&&x.name===name&&x.args.digest===r.digest);
    assert.equal(events.length,1,'expected one matching result');const event=events[0];assert.equal((r.method==='transfer'?event.args.nonce:event.args.oldNonce).toString(),r.request.nonce);
    if(r.method==='revokeSpend'){assert.equal(event.args.newNonce,BigInt(r.request.nonce)+1n);r.state='confirmed_local';}else r.state=event.args.success?'confirmed_local':'confirmed_failed_local';
   }
   r.observed=true;r.receipt={blockHash:receipt.blockHash,blockNumber:receipt.blockNumber,status:receipt.status};
  }
 }
 write(file,r,trusted);return publicView(r);
}
async function broadcastUnlocked(file,trusted,rpc,approval){
 // Fresh chain observation overrides saved status before every explicitly requested retry.
 const status=await reconcileUnlocked(file,trusted,rpc);assert.equal(approval,'REBROADCAST '+status.hash,'exact hash approval required');
 assert.equal(status.state,'submission_unknown','already included or reorg requires review');
 const r=read(file,trusted),tx=e.Transaction.from(r.raw);
 const nonce=BigInt(await rpc('eth_getTransactionCount',[trusted.relay,'latest']));assert.equal(nonce,BigInt(tx.nonce),'relay nonce already consumed or gap');
 const iface=new e.Interface(trusted.abi),digestMethod=r.method==='transfer'?'transferDigest':'revokeDigest';
 const digest=await rpc('eth_call',[{to:trusted.account,data:iface.encodeFunctionData(digestMethod,[r.request])},'latest']);assert.equal(iface.decodeFunctionResult(digestMethod,digest)[0],r.digest);
 const result=await rpc('eth_call',[{from:trusted.relay,to:trusted.account,data:r.data,gas:e.toQuantity(tx.gasLimit)},'latest']);
 if(r.method==='transfer')assert.equal(iface.decodeFunctionResult('transfer',result)[0],true,'asset simulation failure');
 // Exact bytes only: no new signer, fee bump, payload edit or relay nonce allocation.
 r.state='submission_unknown';write(file,r,trusted);
 try{assert.equal(await rpc('eth_sendRawTransaction',[r.raw]),r.hash);r.state='submitted';}catch{r.state='submission_unknown';}
 write(file,r,trusted);return publicView(r);
}
async function action(file,fn){let fd;try{fd=fs.openSync(file+'.action-lock','wx',0o600);fs.writeFileSync(fd,JSON.stringify({pid:process.pid,created:new Date().toISOString()}));fs.fsyncSync(fd);return await fn();}finally{if(fd!==undefined){fs.closeSync(fd);fs.unlinkSync(file+'.action-lock');}}}
const reconcile=(file,trusted,rpc)=>action(file,()=>reconcileUnlocked(file,trusted,rpc));
const broadcast=(file,trusted,rpc,approval)=>action(file,()=>broadcastUnlocked(file,trusted,rpc,approval));
module.exports={prepare,read,write,reconcile,broadcast,publicView};
