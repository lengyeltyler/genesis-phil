// All private-key use is local to the user's Mac. Public identifiers and gas receipts only.
const e=require('ethers'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {connect,software,CHAIN}=require('./network.cjs');
const {selection,fees}=require('./fees.cjs');
const {persistent}=require('./persistent.cjs');
const {routes}=require('./relay.cjs');
const {initialReceipts}=require('./deployment-readback.cjs');
const {serve}=require('../mobile/server.cjs');
const mode=process.argv[2]||'check';
async function run(){
  if(!['check','start'].includes(mode))throw Error('Choose check or start');
  const p=await connect(),chosen=await selection(p);
  if(mode==='check'){p.destroy();return;}
  if(!chosen.balance)throw Error('The selected software signer has no Sepolia ETH');
  if(chosen.address!==software)throw Error('Sender mismatch');
  const envfile=process.env.PHIL_TEST_SIGNER_FILE||path.join(os.homedir(),'Desktop/Old/phil_replica_candidate/.env');
  const match=fs.readFileSync(envfile,'utf8').match(/^\s*(?:export\s+)?PRIVATE_KEY\s*=\s*["']?((?:0x)?[a-fA-F0-9]{64})["']?\s*(?:#.*)?$/m);
  if(!match)throw Error('Earlier Sepolia software signer is unavailable');
  const signer=new e.Wallet(match[1],p);
  if(signer.address!==chosen.address)throw Error('Local key does not match selected public sender');
  const home=path.join(os.homedir(),'.phil-sprint4-sepolia');
  fs.mkdirSync(home,{recursive:true,mode:0o700});
  const pending=path.join(home,'pending-'+software+'.json'),ledger=path.join(home,'receipts.jsonl');
  // Retain only a chain-bound, signed public transaction until confirmed. This permits exact rebroadcast after a process crash.
  async function settled(record){
    let receipt=await p.getTransactionReceipt(record.hash);
    if(!receipt && !await p.getTransaction(record.hash)) {
      const transaction=e.Transaction.from(record.signed);
      if(transaction.chainId!==CHAIN || transaction.from!==software || transaction.hash!==record.hash ||
         transaction.value!==0n)throw Error('Invalid pending Sepolia transaction');
      try{await p.broadcastTransaction(record.signed);}catch(error){
        if(!await p.getTransaction(record.hash))throw Error('Could not reconcile '+record.hash+'. RPC reported '+error.code);
      }
    }
    if(!receipt)receipt=await p.waitForTransaction(record.hash,1,180000);
    if(!receipt)throw Error('Unconfirmed transaction '+record.hash+'. Restart to reconcile.');
    const result={chainId:Number(CHAIN),sender:signer.address,operation:record.label,deployed:record.deployed,hash:record.hash,block:receipt.blockNumber,
      gas:String(receipt.gasUsed),feeWei:String(receipt.fee),status:receipt.status};
    fs.appendFileSync(ledger,JSON.stringify(result)+'\n',{mode:0o600});
    console.log('Sepolia receipt',JSON.stringify(result));fs.unlinkSync(pending);
    if(receipt.status!==1)throw Error('Public transaction reverted: '+record.hash);
    return receipt;
  }
  if(fs.existsSync(pending))await settled(JSON.parse(fs.readFileSync(pending)));
  const send=async(tx,label,deployed)=>{
    if(await p.send('eth_chainId',[])!=='0xaa36a7')throw Error('RPC chain changed');
    if(BigInt(tx.value||0)!==0n)throw Error('Unexpected ETH payment');
    const estimate=await p.estimateGas({...tx,from:signer.address});
    const gasLimit=estimate*115n/100n+10000n,price=await fees(p);
    const balance=await p.getBalance(signer.address,'pending');
    if(gasLimit*price.maxFeePerGas>balance)throw Error(label+' requires up to '+e.formatEther(gasLimit*price.maxFeePerGas)+' Sepolia ETH; available '+e.formatEther(balance));
    const nonce=await p.getTransactionCount(signer.address,'pending');
    const signed=await signer.signTransaction({type:2,chainId:CHAIN,nonce,...price,gasLimit,to:tx.to,data:tx.data,value:0n});
    const hash=e.keccak256(signed),record={hash,label,signed,deployed};
    console.log('Submitting',label,hash,'fee ceiling',e.formatEther(gasLimit*price.maxFeePerGas),'Sepolia ETH');
    fs.writeFileSync(pending,JSON.stringify(record),{mode:0o600,flag:'wx'});
    return settled(record);
  };
  const history=fs.existsSync(ledger)?fs.readFileSync(ledger,'utf8').split('\n').filter(Boolean).map(line=>JSON.parse(line)):[];
  const net=await persistent(p,send,true,[...initialReceipts,...history.filter(r=>r.status===1)]);
  console.log('Persistent Sepolia test collection',net.nft.target);
  await serve(routes(net),true,net.nft.target);
}
run().catch(err=>{console.error(err.shortMessage||err.message);process.exitCode=1;});
