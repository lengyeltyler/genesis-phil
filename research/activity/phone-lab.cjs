'use strict';
// Standalone test driver. No browser imports, external RPC, wallet files or user keys.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
async function run(){
  const root=path.resolve(__dirname,'../pq-01');
  process.chdir(root);
  for(const key of Object.keys(process.env))if(key.startsWith('HARDHAT_'))delete process.env[key];
  process.env.HARDHAT_CONFIG=path.join(root,'hardhat.config.cjs');
  process.env.HARDHAT_NETWORK='hardhat';
  const req=require('node:module').createRequire(path.join(root,'package.json'));
  const {network}=req('hardhat');
  assert(network.name==='hardhat' && !network.config.forking?.enabled);
  const rpc=(m,...args)=>network.provider.send(m,args);
  assert.equal(await rpc('eth_chainId'),'0x7a69');
  assert.equal(await rpc('eth_blockNumber'),'0x0');
  const E=require('../pq-09/encoding.cjs'),{e}=E;
  const sources={};
  for(const [dir,names] of [[5,['SLH128sV5Study']],[6,['ControlV6Study','TransferStudy','Adversaries']],[9,['TransferRevokeStudy']]]){
    for(const n of names)sources[n+'.sol']={content:fs.readFileSync(path.join(__dirname,'../pq-0'+dir,n+'.sol'),'utf8')};
  }
  const compiled=JSON.parse(req('solc').compile(JSON.stringify({language:'Solidity',sources,settings:{
    viaIR:true,optimizer:{enabled:true,runs:200},evmVersion:'cancun',outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}
  }})));
  assert(!compiled.errors?.some(x=>x.severity==='error'));
  const provider=new e.BrowserProvider(network.provider),sender=await provider.getSigner();
  async function deploy(name,...args){
    const a=Object.values(compiled.contracts).map(x=>x[name]).find(Boolean);
    const c=await new e.ContractFactory(a.abi,a.evm.bytecode.object,sender).deploy(...args);
    await c.waitForDeployment();
    return c;
  }
  const sph=(await import(req.resolve('@noble/post-quantum/slh-dsa.js'))).slh_dsa_sha2_128s;
  const pairs=Array.from({length:4},()=>sph.keygen());
  try{
    const pub=pairs.map(p=>e.hexlify(p.publicKey));
    assert.equal(new Set(pub).size,4);
    const initial=pub.slice(0,3),next=[pub[0],pub[3],pub[2]];
    const sign=(i,d,ctx=E.controlContext)=>e.hexlify(sph.sign(e.getBytes(d),pairs[i].secretKey,{context:e.toUtf8Bytes(ctx)}));
    const verifier=await deploy('SLH128sV5Study'),token=await deploy('LabToken');
    const hashCode=async c=>e.keccak256(await provider.getCode(c.target));
    const wallet=await deploy('TransferRevokeStudy',verifier.target,await hashCode(verifier),initial,token.target,await hashCode(token));
    const options={gasLimit:16777216n};
    const send=async promise=>{
      const receipt=await (await promise).wait();
      assert.equal(receipt.status,1);
      return receipt.hash;
    };
    await send(sender.sendTransaction({to:wallet.target,value:e.parseEther('10')}));
    await send(token.mint(wallet.target,1000000));
    const latest=()=>rpc('eth_getBlockByNumber','latest',false);
    async function capture(expected){
      const b=await latest();
      const keys=await Promise.all([0,1,2].map(i=>wallet.keys(i)));
      assert.deepEqual(keys,expected);
      return {block:Number(b.number),time:Number(b.timestamp),address:wallet.target,
        wei:String(BigInt(await rpc('eth_getBalance',wallet.target,b.number))),
        tokens:String(await token.balanceOf(wallet.target)),epoch:Number(await wallet.epoch()),
        frozen:await wallet.transfersFrozen(),oldRetired:await wallet.retired(pub[1]),
        fingerprints:keys.map(k=>e.keccak256(k))};
    }
    const before=await capture(initial);
    assert(!before.frozen && !before.oldRetired && before.epoch===0);
    assert.equal(before.wei,String(e.parseEther('10')));
    assert.equal(before.tokens,'1000000');
    const header=async time=>({epoch:await wallet.epoch(),nonce:await wallet.controlNonce(),
      validAfter:time-1,validUntil:time+600,previous:await wallet.pendingId()});
    const h=await header(before.time);
    const env={chain:31337,account:wallet.target,profile:await wallet.profile(),keys:initial};
    const id=E.change(env,h,next).digest;
    assert.equal(id,await wallet.changeDigest(h,next));
    const proofs=[0,3,2].map((k,i)=>sign(k,E.possession(id,i),E.popContext));
    // No participation from the missing phone in the proposal.
    const proposal=await send(wallet.propose(h,next,[0,2],[sign(0,id),sign(2,id)],proofs,options));
    const pending=await capture(initial);
    assert(pending.frozen && !pending.oldRetired && pending.epoch===0);
    assert.equal(await wallet.pendingId(),id);
    const ready=Number(await wallet.readyAt());
    assert.equal(ready-pending.time,172800);
    await assert.rejects(wallet.finalize.staticCall(id,next,options),err=>err.reason==='delay');
    await rpc('evm_setNextBlockTimestamp',ready);
    const finalization=await send(wallet.finalize(id,next,options));
    const after=await capture(next);
    assert(after.oldRetired && !after.frozen && after.epoch===1 && after.time===ready);
    assert.equal(await wallet.pendingId(),e.ZeroHash);
    for(const key of ['address','wei','tokens'])assert(before[key]===pending[key] && pending[key]===after[key]);
    // Same fresh challenge, same second signer. Only the phone signature changes.
    const check=await header(after.time);
    const digest=E.invalidate({...env,keys:next},check).digest;
    assert.equal(await wallet.invalidateDigest(check),digest);
    const computer=sign(0,digest);
    const tryPair=i=>wallet.invalidateNonce.staticCall(check,[0,1],[computer,sign(i,digest)],options);
    await assert.rejects(tryPair(1),err=>err.reason==='signature');
    await tryPair(3);
    assert.equal(await wallet.controlNonce(),check.nonce);
    const report={schema:'Phil.LocalPhoneReplacement.v1',chain:31337,before,pending,ready,after,proposal,finalization,
      earlyFinalization:'delay',oldPair:'signature refused',newPair:'accepted in simulation'};
    // Public evidence only. stdout lets the operator choose where to retain a rerun.
    console.log(JSON.stringify(report,null,2));
  }finally{for(const p of pairs)p.secretKey.fill(0);}
}
run().catch(err=>{console.error('Local rehearsal failed',err.reason||err.code||'unknown',err.stack?.split('\n').find(x=>x.includes('phone-lab.cjs:')));process.exitCode=1;});
