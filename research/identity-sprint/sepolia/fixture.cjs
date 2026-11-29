// Test-only relay against a separate disposable Hardhat node. Never accepts a remote URL.
const e=require('ethers');
const {persistent}=require('./persistent.cjs');
const {routes}=require('./relay.cjs');
const {proxy,runtime}=require('./network.cjs');
async function run(){
  const p=new e.JsonRpcProvider('http://127.0.0.1:18545',undefined,{cacheTimeout:-1});p.pollingInterval=100;
  if(!(await p.send('web3_clientVersion',[])).includes('Hardhat'))throw Error('Expected local Hardhat');
  await p.send('hardhat_setCode',[proxy,runtime]);const signer=await p.getSigner();
  const send=async(tx,label)=>{const receipt=await(await signer.sendTransaction(tx)).wait();
    console.log(label,receipt.hash,String(receipt.gasUsed));return receipt;};
  const network=await persistent(p,send,true);
  await require('../mobile/server.cjs').serve(routes(network),true,network.nft.target);
}
run().catch(e=>{console.error(e);process.exitCode=1;});
