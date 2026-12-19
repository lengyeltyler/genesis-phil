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
  const lab = await require('../pq-10/workflow.cjs').openLab();
  try {
    const {account,chain,token} = lab.info();
    const balance = await rpc.send('eth_getBalance', [account,'latest']);
    const accountView = {account,chain,token,eth:req('ethers').formatEther(balance)};
    const publish = () => {
      const drafts = lab.list().map(({id,kind,state,request,digest,signers,hash}) => {
        assert(['prepared','reviewed'].includes(state) && hash===null && signers.length===0);
        const {nonce,asset,amount,recipient,fee,feeRecipient,validAfter,validUntil} = request;
        const type = kind==='revoke' ? 'revoke' : asset===token ? 'token' : 'eth';
        if (type==='eth') assert.equal(asset,req('ethers').ZeroAddress);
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
