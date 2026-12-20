'use strict';
// One fixed fixture. Guided mode accepts exact, one-use terminal decisions only.
const {decide,Stopped}=require('./decision.cjs');
const assert=require('node:assert/strict');
const path=require('node:path');
const root=path.resolve(__dirname,'../pq-01');
const req=require('node:module').createRequire(path.join(root,'package.json'));

async function run(){
  const guided=process.argv[2]==='--guided';
  assert(process.send && process.argv.length===(guided?3:2));
  process.chdir(root);
  for(const key of Object.keys(process.env))if(key.startsWith('HARDHAT_'))delete process.env[key];
  process.env.HARDHAT_CONFIG=path.join(root,'hardhat.config.cjs');
  process.env.HARDHAT_NETWORK='hardhat';
  const {network}=req('hardhat'),e=req('ethers');
  const rpc=(method,...params)=>network.provider.send(method,params);
  assert.equal(network.name,'hardhat');
  assert(!network.config.forking?.enabled && !network.config.url);
  assert.equal(await rpc('eth_chainId'),'0x7a69');
  assert.equal(await rpc('eth_blockNumber'),'0x0');
  const [,recipient,beneficiary]=await rpc('eth_accounts');
  const lab=await require('../pq-10/workflow.cjs').openLab();
  const steps=[];
  let result;
  try{
    const {account,chain,signerSlots}=lab.info();
    assert.equal(chain,31337);
    assert.deepEqual(signerSlots,[0,2]);
    assert.equal(new Set([account,recipient,beneficiary]).size,3);
    const abi=new e.Interface(['function spendNonce() view returns(uint256)','function keys(uint256) view returns(bytes32)']);
    async function read(block){
      const balance=async address=>BigInt(await rpc('eth_getBalance',address,block));
      const nonce=BigInt(await rpc('eth_call',{to:account,data:abi.encodeFunctionData('spendNonce')},block));
      return {wallet:await balance(account),recipient:await balance(recipient),fee:await balance(beneficiary),nonce};
    }
    const block=await rpc('eth_blockNumber');
    const before=await read(block);
    assert.equal(before.nonce,0n);
    assert.equal(before.wallet,e.parseEther('10'));
    const fingerprints=await Promise.all(signerSlots.map(async slot=>
      e.keccak256(await rpc('eth_call',{to:account,data:abi.encodeFunctionData('keys',[slot])},block))));
    assert.notEqual(fingerprints[0],fingerprints[1]);
    const {id,request}=await lab.prepare('eth');
    assert.deepEqual(request,{epoch:'0',nonce:'0',validAfter:request.validAfter,validUntil:request.validUntil,
      asset:e.ZeroAddress,recipient,amount:'1000',feeRecipient:beneficiary,fee:'10',assetGas:'200000',feeGas:'50000'});
    assert.equal(BigInt(request.validUntil)-BigInt(request.validAfter),601n);
    const emit=phase=>{
      if(process.connected)process.send({phase,account,recipient,beneficiary,fingerprints,steps,
        amount:request.amount,fee:request.fee,before:String(before.wallet),...result});
    };
    const op=await lab.review(id);
    const digest=op.digest;
    assert.match(digest,/^0x[0-9a-f]{64}$/);
    function record(row,state,slots){
      assert.equal(row.id,id);
      assert.equal(row.state,state);
      assert.equal(row.digest,digest);
      assert.deepEqual(row.request,request);
      assert.deepEqual(row.signers,slots);
      steps.push({state,digest,slots,hash:row.hash});
      emit(state);
    }
    record(op,'reviewed',[]);
    const approve=slot=>async(display,challenge)=>{
      assert.equal(challenge,digest);
      assert(display.includes(digest));
      if(guided){
        const fingerprint=fingerprints[signerSlots.indexOf(slot)];
        await decide(process,'SIGN-'+slot,digest,display+'\nSigning key fingerprint: '+fingerprint);
        emit('signing');
      }
      return 'APPROVE '+digest;
    };
    record(await lab.sign(id,0,approve(0)),'partially_signed',[0]);
    record(await lab.sign(id,2,approve(2)),'signed',[0,2]);
    if(guided){
      await decide(process,'SUBMIT',digest,[
        'Both test signatures verified. Submit once to local chain 31337?',
        'Wallet: '+account,'Recipient: '+recipient,'Fee recipient: '+beneficiary,
        'Payment: 1,000 wei + 10 wei fee = 1,010 wei total. Relay gas is separate.',
        'Signed request digest: '+digest
      ].join('\n'));
      emit('submitting');
    }
    const sent=await lab.submit(id);
    assert.match(sent.hash,/^0x[0-9a-f]{64}$/);
    assert(['submitted','submission_unknown'].includes(sent.state));
    record(sent,sent.state,[0,2]);
    const checked=await lab.reconcile(id);
    assert.equal(checked.hash,sent.hash);
    assert.equal(checked.state,'confirmed_local');
    const receipt=await rpc('eth_getTransactionReceipt',sent.hash);
    assert.equal(receipt.status,'0x1');
    const after=await read(receipt.blockNumber);
    assert.equal(before.wallet-after.wallet,1010n);
    assert.equal(after.recipient-before.recipient,1000n);
    assert.equal(after.fee-before.fee,10n);
    assert.equal(after.nonce,before.nonce+1n);
    result={after:String(after.wallet),block:String(BigInt(receipt.blockNumber)),
      credited:String(after.recipient-before.recipient),feePaid:String(after.fee-before.fee),
      nonceBefore:String(before.nonce),nonceAfter:String(after.nonce)};
    record(checked,'confirmed_local',[0,2]);
  }catch(err){
    if(!guided || !(err instanceof Stopped))throw err;
    if(process.connected)process.send({stopped:err.message});
  }finally{await lab.close()}
  if(process.connected)process.send({phase:'cleaned'});
}
run().catch(()=>{process.exitCode=1}).finally(()=>{if(process.connected)process.disconnect()});
