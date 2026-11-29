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
  const p=await require('./network.cjs').connect(async candidate=>{
    const evidence=await candidate.getTransactionReceipt('0xca381402d5776fc4ed948fee2d2c592f54cc97b3b3e58ff364681a96a0e54343');
    if(!evidence)throw Error('Historical receipt unavailable');
    // Some public endpoints permit historical code reads but restrict historical calls.
    await new e.Contract(evidence.to,['function epoch() view returns(uint256)'],candidate).epoch({blockTag:evidence.blockNumber});
  });try{
    for(const record of initialReceipts){const r=await verifyReceipt(p,record.hash);
      console.log(record.operation,r.address,'receipt block',r.block,'runtime bytes',e.dataLength(r.code),'runtime hash',e.keccak256(r.code));}
    const receipt=await p.getTransactionReceipt('0xca381402d5776fc4ed948fee2d2c592f54cc97b3b3e58ff364681a96a0e54343');
    const collection=new e.Contract('0xd67AaccaBE702128a4157b2EadA777819334f900',[
      'event Transfer(address indexed from,address indexed to,uint256 indexed tokenId)',
      'function ownerOf(uint256) view returns(address)'],p);
    const assert=require('node:assert/strict');
    assert.equal(receipt.status,1);
    const account=receipt.to;
    const transfers=receipt.logs.filter(log=>log.address===collection.target &&
      log.topics[0]===e.id('Transfer(address,address,uint256)')).map(log=>collection.interface.parseLog(log).args);
    assert.equal(transfers.length,2);
    assert.deepEqual(transfers.map(x=>[x.from,x.to,x.tokenId]),[
      [account,collection.target,BigInt(account)],[collection.target,account,BigInt(account)]]);
    const owner=await collection.ownerOf(BigInt(account),{blockTag:receipt.blockNumber});
    assert.equal(owner,account);
    const epoch=await new e.Contract(account,['function epoch() view returns(uint256)'],p).epoch({blockTag:receipt.blockNumber});
    assert.equal(epoch,2n);
    console.log('Verified recovered holder',account,'epoch',String(epoch),'at block',receipt.blockNumber);
  }finally{p.destroy();}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
module.exports={initialReceipts,readMinedCode,verifyReceipt};
