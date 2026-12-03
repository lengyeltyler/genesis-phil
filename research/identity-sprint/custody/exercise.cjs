const assert = require('node:assert/strict');
const e = require('ethers');
const {build} = require('./build.cjs');
const {createLogin} = require('./login.cjs');
const abi=e.AbiCoder.defaultAbiCoder();
const hash=(types,values)=>e.keccak256(abi.encode(types,values));

async function exercise({runner,nft,v1Address,token,perform,ownerV1,recoveryV1}) {
  const nftAddress=await nft.getAddress();
  const {account,daily,recovery,generate,gas}=await build(runner,nftAddress);
  const address=await account.getAddress();
  const replacement=await generate('rotatedDailyBlob');
  const restored=await generate('restoredDailyBlob');
  const uri=await nft.tokenURI(token);
  await perform('transferPhil',[token,address]);
  assert.equal(await nft.ownerOf(token),address);

  const deadline=(await runner.provider.getBlock('latest')).timestamp+3600;
  const transferPayload=hash(['uint256','address'],[token,v1Address]);
  async function transferSig(key) {
    return key.sign(await account.actionDigest(0,transferPayload,deadline));
  }
  async function denied(call) {
    await assert.rejects(call,err=>e.isError(err,'CALL_EXCEPTION'));
  }
  async function measure(label,tx) {
    const receipt=await (await tx).wait();
    assert.equal(receipt.status,1);
    gas[label]=String(receipt.gasUsed);
  }
  async function replace(recovering,next,authority,label) {
    const code=await runner.provider.getCode(next.blob);
    const payload=hash(['address','bytes32'],[next.blob,e.keccak256(code)]);
    const digest=await account.actionDigest(recovering?2:1,payload,deadline);
    const approval=authority.sign(digest), acceptance=next.sign(digest);
    await denied(account.replaceDaily.staticCall(recovering,next.blob,deadline,approval,daily.sign(digest)));
    await measure(label,account.replaceDaily(recovering,next.blob,deadline,approval,acceptance,{gasLimit:6000000}));
    assert.equal(await account.dailyKey(),next.blob);
    await denied(account.replaceDaily.staticCall(recovering,next.blob,deadline,approval,acceptance));
  }
  function site() { return createLogin(account,nft,'https://phil-sprint.invalid'); }
  async function login(verifier,key,holder=true) {
    const challenge=await verifier.issue(holder?token:null);
    return verifier.verify(challenge.id,key.sign(challenge.digest));
  }
  const first=site();
  assert(await login(first,daily));
  const stale=await first.issue(token);
  const obsolete=await transferSig(daily);
  await replace(false,replacement,daily,'dailyRotation');
  assert.equal(await first.verify(stale.id,daily.sign(stale.digest)),false);
  const restarted=site();
  assert(await login(restarted,replacement));
  assert.equal(await login(restarted,daily),false);
  assert.equal(await login(restarted,recovery),false);
  await denied(account.transfer.staticCall(token,v1Address,deadline,obsolete));
  for(const key of [daily,recovery]) {
    await denied(account.transfer.staticCall(token,v1Address,deadline,await transferSig(key)));
  }
  const transferDigest=await account.actionDigest(0,transferPayload,deadline);
  for(const legacy of [ownerV1,recoveryV1]) {
    const sig=await legacy.signMessage(e.getBytes(transferDigest));
    await denied(account.transfer.staticCall(token,v1Address,deadline,sig));
  }
  const valid=await transferSig(replacement);
  await denied(account.transfer.staticCall(token,await runner.getAddress(),deadline,valid));
  await measure('transferAfterRotation',account.transfer(token,v1Address,deadline,valid,{gasLimit:3500000}));
  assert.equal(await nft.ownerOf(token),v1Address);
  assert.equal(await login(restarted,replacement),false);
  assert(await login(restarted,replacement,false)); // Personal login survives the sale.
  await perform('transferPhil',[token,address]);
  await denied(account.transfer.staticCall(token,v1Address,deadline,valid));
  const resetPayload=hash(['address','bytes32'],[restored.blob,e.keccak256(await runner.provider.getCode(restored.blob))]);
  const reset=await account.actionDigest(2,resetPayload,deadline);
  for (const legacy of [ownerV1,recoveryV1]) {
    await denied(account.replaceDaily.staticCall(true,restored.blob,deadline,
      await legacy.signMessage(e.getBytes(reset)),restored.sign(reset)));
  }
  await denied(account.replaceDaily.staticCall(true,restored.blob,deadline,replacement.sign(reset),restored.sign(reset)));
  // No current daily signature is supplied in the device-loss path.
  await replace(true,restored,recovery,'deviceLossRecovery');
  assert.equal(await account.epoch(),3n);
  assert(await login(site(),restored));
  for(const old of [daily,replacement]) {
    assert.equal(await login(site(),old),false);
    await denied(account.transfer.staticCall(token,v1Address,deadline,await transferSig(old)));
  }
  const revived=hash(['address','bytes32'],[daily.blob,e.keccak256(await runner.provider.getCode(daily.blob))]);
  const revive=await account.actionDigest(1,revived,deadline);
  await denied(account.replaceDaily.staticCall(false,daily.blob,deadline,restored.sign(revive),daily.sign(revive)));
  const finalSignature=await transferSig(restored);
  await measure('transferAfterRecovery',account.transfer(token,v1Address,deadline,finalSignature,{gasLimit:3500000}));
  assert.equal(await nft.ownerOf(token),v1Address);
  assert.equal(await nft.tokenURI(token),uri);
  const nextDaily=await generate('pairedDailyBlob'), nextRecovery=await generate('pairedRecoveryBlob');
  async function pairPayload(d,r) {
    return hash(['address','bytes32','address','bytes32'],[d.blob,
      e.keccak256(await runner.provider.getCode(d.blob)),r.blob,e.keccak256(await runner.provider.getCode(r.blob))]);
  }
  async function pairArgs(d,r,old) {
    const digest=await account.actionDigest(4,await pairPayload(d,r),deadline);
    return [d.blob,r.blob,deadline,old.sign(digest),d.sign(digest),r.sign(digest)];
  }
  const pair=await pairArgs(nextDaily,nextRecovery,recovery);
  await denied(account.recoverPair.staticCall(...pair.slice(0,5),pair[4]));
  assert.equal(await account.dailyKey(),restored.blob);
  assert.equal(await account.recoveryKey(),recovery.blob);
  await measure('atomicPairRecovery',account.recoverPair(...pair,{gasLimit:7500000}));
  assert.equal(await account.dailyKey(),nextDaily.blob);
  assert.equal(await account.recoveryKey(),nextRecovery.blob);
  await denied(account.recoverPair.staticCall(...pair));
  // Both proposed keys are genuinely fresh here. Only the recovery authority differs.
  const laterDaily=await generate('controlDailyBlob'), laterRecovery=await generate('controlRecoveryBlob');
  await denied(account.recoverPair.staticCall(...await pairArgs(laterDaily,laterRecovery,recovery)));
  await account.recoverPair.staticCall(...await pairArgs(laterDaily,laterRecovery,nextRecovery));
  assert.equal(await account.epoch(),4n);
  console.log('CUSTODY VERIFIED',JSON.stringify({token:String(token),epoch:String(await account.epoch()),gas}));
}
module.exports={exercise};
