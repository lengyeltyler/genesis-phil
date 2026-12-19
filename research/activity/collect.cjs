'use strict';
// Fixed disposable workflow. The parent can receive snapshots but supplies no commands.
const path = require('node:path');
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');
const root = path.resolve(__dirname, '../pq-01');
const req = createRequire(path.join(root, 'package.json'));

async function collect() {
  assert(process.send);
  process.chdir(root);
  for (const key of Object.keys(process.env)) if (key.startsWith('HARDHAT_')) delete process.env[key];
  process.env.HARDHAT_CONFIG = path.join(root, 'hardhat.config.cjs');
  process.env.HARDHAT_NETWORK = 'hardhat';
  const hre = req('hardhat');
  assert.equal(hre.network.name, 'hardhat');
  const rpc = hre.network.provider;
  assert.equal(await rpc.send('eth_chainId', []), '0x7a69');
  const lab = await require('../pq-10/workflow.cjs').openLab({readOnlySetup:true});
  try {
    assert.deepEqual(Object.keys(lab).sort(),['close','info','list','prepare','review']);
    const {account,chain,token,signerSlots} = lab.info();
    assert.deepEqual(signerSlots,[0,1,2]);
    const {Interface,formatEther,keccak256,ZeroAddress} = req('ethers');
    const block = await rpc.send('eth_blockNumber', []);
    const abi = new Interface([
      'function balanceOf(address) view returns (uint256)',
      'function spendNonce() view returns (uint256)',
      'function keys(uint256) view returns (bytes32)'
    ]);
    async function read(to,method,...args) {
      const data = abi.encodeFunctionData(method,args);
      const raw = await rpc.send('eth_call',[{to,data},block]);
      return abi.decodeFunctionResult(method,raw)[0];
    }
    const balance = await rpc.send('eth_getBalance', [account,block]);
    const units = await read(token,'balanceOf',account);
    const nonceAtStart = String(await read(account,'spendNonce'));
    const slots = [];
    for (const slot of [0,1,2]) {
      const key = await read(account,'keys',slot);
      assert(BigInt(key)!==0n);
      slots.push({slot,fingerprint:keccak256(key),configured:signerSlots.includes(slot)});
    }
    assert.equal(new Set(slots.map(s=>s.fingerprint)).size,3);
    const accountView = {account,chain,token,eth:formatEther(balance),wei:String(BigInt(balance)),
      units:String(units),slots,block:String(BigInt(block)),nonceAtStart};
    const publish = () => {
      const drafts = lab.list().map(({id,kind,state,request,digest,signers,hash}) => {
        assert(['prepared','reviewed'].includes(state) && hash===null && signers.length===0);
        const {nonce,asset,amount,recipient,fee,feeRecipient,validAfter,validUntil} = request;
        const type = kind==='revoke' ? 'revoke' : asset===token ? 'token' : 'eth';
        assert.equal(nonce,nonceAtStart);
        if (type==='eth') assert.equal(asset,ZeroAddress);
        else if (type==='token') assert.equal(asset,token);
        return {id,type,state,nonce,amount,recipient,fee,feeRecipient,validAfter,validUntil,digest};
      });
      process.send({...accountView,drafts});
    };
    publish();
    for (const type of ['eth','token','revoke']) {
      const {id} = await lab.prepare(type);
      publish();
      await lab.review(id);
      publish();
    }
  } finally {
    await lab.close();
  }
}
collect().catch(()=>{process.exitCode=1;}).finally(()=>process.disconnect());
