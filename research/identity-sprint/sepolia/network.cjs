const e=require('ethers');
const CHAIN=11155111n;
const software='0x4Ee37995416698B0CdBE10dA68d5Fc182dC3Dc62';
const hardware='0xDFA0C87C084aF610ef28F5d16e58995713874683';
const proxy='0x4e59b44847b379578588920cA78FbF26c0B4956C';
const runtime='0x7fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffe03601600081602082378035828234f58015156039578182fd5b8082525050506014600cf3';
async function connect(checkProvider){
  for(const url of process.env.PHIL_SEPOLIA_RPC?[process.env.PHIL_SEPOLIA_RPC]:['https://ethereum-sepolia-rpc.publicnode.com','https://sepolia.drpc.org','https://ethereum-sepolia.publicnode.com', 'https://sepolia.gateway.tenderly.co','https://gateway.subquery.network/rpc/ethereum-sepolia']){
    const request=new e.FetchRequest(url);request.timeout=12000;
    const p=new e.JsonRpcProvider(request,undefined,{batchMaxCount:1,cacheTimeout:-1});
    try{
      if(BigInt(await p.send('eth_chainId',[]))!==CHAIN)throw Error('Wrong chain');
      if((await p.getCode(proxy)).toLowerCase()!==runtime)throw Error('Unexpected CREATE2 factory');
      if(checkProvider)await checkProvider(p);
      return p;
    }catch{p.destroy();}
  }
  throw Error('Unable to verify Ethereum Sepolia and the deterministic deployment proxy on this connection.');
}
async function inspect(){
  const p=await connect();try{
    await require('./fees.cjs').selection(p);
    const blockTag=await p.getBlockNumber();
    for(const address of [software,hardware]){
      console.log(JSON.stringify({chainId:Number(CHAIN),block:blockTag,address,
        balanceETH:e.formatEther(await p.getBalance(address,blockTag)),nonce:await p.getTransactionCount(address,blockTag)}));
    }
  }finally{p.destroy();}
}
if(require.main===module)inspect().catch(err=>{console.error(err.message);process.exitCode=1;});
module.exports={connect,CHAIN,software,hardware,proxy,runtime};
