const e=require('ethers');
const {proxy,software,CHAIN}=require('./network.cjs');
const initialReceipts=[
  {operation:'shared SHAKE helper',hash:'0xe0936c2c52d616bf2c47018ade9f68eea7f999b5e0b52b3f2cc3c8b10d7f98ec'},
  {operation:'ML-DSA-44 verifier',hash:'0x8dd8ca15ba2cfe353c474eed126e669956ed6bc7b9a460f06728440ad2264158'}
];
async function readMinedCode(p,address,block,hash){
  let cause;
  for(let i=0;i<7;i++){
    try{
      const code=await p.getCode(address,block);
      if(code!=='0x') return code;
      cause='empty code';
    }catch(err){cause=err.shortMessage||err.message;}
    if(i<6)await new Promise(resolve=>setTimeout(resolve,2000));
  }
  throw Error('Cannot confirm code at '+address+' at receipt block '+block+' for '+hash+' ('+cause+'). No replacement transaction was sent.');
}
async function verifyReceipt(p,hash,expectedData){
  const [tx,r]=await Promise.all([p.getTransaction(hash),p.getTransactionReceipt(hash)]);
  if(!tx || !r || r.status!==1 || tx.blockHash!==r.blockHash || tx.chainId!==CHAIN ||
     tx.to!==proxy || tx.from!==software || tx.value!==0n || (expectedData && tx.data!==expectedData))
    throw Error('Confirmed deployment evidence mismatch for '+hash);
  const address=e.getCreate2Address(proxy,e.dataSlice(tx.data,0,32),e.keccak256(e.dataSlice(tx.data,32)));
  const code=await readMinedCode(p,address,r.blockNumber,hash);
  return {address,code,block:r.blockNumber};
}
if(require.main===module)(async()=>{
  const p=await require('./network.cjs').connect();try{
    for(const record of initialReceipts){const r=await verifyReceipt(p,record.hash);
      console.log(record.operation,r.address,'receipt block',r.block,'runtime bytes',e.dataLength(r.code),'runtime hash',e.keccak256(r.code));}
  }finally{p.destroy();}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
module.exports={initialReceipts,readMinedCode,verifyReceipt};
