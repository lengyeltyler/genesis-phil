'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path');
const methods=['eth_chainId','eth_getBlockByNumber','eth_getProof','eth_getTransactionReceipt',
  'eth_getTransactionByHash','eth_getTransactionCount','eth_pendingTransactions',
  'txpool_content','txpool_status','txpool_inspect'];
function restricted(send) {
  return async (method,params,signal)=>{
    if(!methods.includes(method)) throw Error('unsupported read');
    signal?.throwIfAborted();
    const response=await send(method,params,signal);
    signal?.throwIfAborted();
    return response;
  };
}
async function preflight(read,relay) {
  const chain=await read('eth_chainId',[]);
  assert.equal(BigInt(chain),31337n);
  const genesis=await read('eth_getBlockByNumber',['0x0',false]);
  const head=await read('eth_getBlockByNumber',['latest',false]);
  const unknown='0x'+'00'.repeat(32);
  const results={};
  for(const [name,method,args] of [
    ['proof','eth_getProof',[relay,[],head.number]],
    ['receipt','eth_getTransactionReceipt',[unknown]],['transaction','eth_getTransactionByHash',[unknown]],
    ...['latest','pending',head.number].map(tag=>['count_'+tag,'eth_getTransactionCount',[relay,tag]]),
    ...methods.slice(6).map(m=>[m,m,[]])
  ]) {
    try {
      const value=await read(method,args);
      results[name]=value===null?'null':Array.isArray(value)?'list':typeof value;
    } catch(e) { results[name]=e.code===-32601||e.code===-32004?'unsupported':'unavailable'; }
  }
  const report={client:'Hardhat '+require('../pq-01/node_modules/hardhat/package.json').version,
    chainId:String(BigInt(chain)),genesis:genesis.hash,head:{number:head.number,hash:head.hash},results};
  fs.writeFileSync(path.join(__dirname,'results/local-node-capabilities.json'),JSON.stringify(report,null,2)+'\n');
  return report;
}
module.exports={restricted,preflight};
