const e=require('ethers');
async function fees(provider){
  const h=await provider.send('eth_feeHistory',['0x5','latest',[20]]);
  const base=BigInt(h.baseFeePerGas.at(-1));
  const bids=(h.reward||[]).map(r=>BigInt(r[0])).filter(n=>n>0n).sort((a,b)=>a<b?-1:1);
  const priority=bids.length?bids[Math.floor(bids.length/2)]:1000000n;
  return {maxFeePerGas:base*2n+priority,maxPriorityFeePerGas:priority};
}
async function selection(p){
  const {software,hardware}=require('./network.cjs');
  const block=await p.getBlockNumber();
  const entries=await Promise.all([software,hardware].map(async address=>({address,balance:await p.getBalance(address,block)})));
  const chosen=entries[0]; // Tyler specified the prior software deployer explicitly.
  const prices=await fees(p);
  console.log('Sepolia block',block,...entries.map(x=>x.address+' '+e.formatEther(x.balance)+' ETH'));
  console.log('Selected',chosen.address,'max fee (gwei)',e.formatUnits(prices.maxFeePerGas,'gwei'),
    'gas affordable at that ceiling',String(chosen.balance/prices.maxFeePerGas));
  return {...chosen,prices};
}
module.exports={fees,selection};
