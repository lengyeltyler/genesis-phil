'use strict';
// Synthetic local provider fixture with real MPT account/storage proofs. No chain/signing.
const req=require('node:module').createRequire(require('node:path').join(__dirname,'../pq-01/package.json'));
const e=req('ethers'),{Trie}=require('../pq-07/node_modules/@ethereumjs/trie');
const h=n=>e.toBeHex(BigInt(n),32),a=n=>e.toBeHex(BigInt(n),20),q=n=>e.toQuantity(BigInt(n));
const hash=(t,v)=>e.keccak256(e.AbiCoder.defaultAbiCoder().encode(t,v));
async function fixture({relayAddress=null}={}){
  const names=['key0','key1','key2','epoch','controlNonce','pendingId','pendingConfig','readyAt','entered','spendNonce'];
  const slots=Object.fromEntries(names.map((n,i)=>[n,String(i)]));
  const values=[1n,2n,3n,0n,0n,0n,0n,0n,0n,7n];
  const storage=new Trie({useKeyHashing:true});
  for(let i=0;i<values.length;i++)if(values[i])await storage.put(e.getBytes(h(i)),e.getBytes(e.encodeRlp(e.toBeHex(values[i]))));
  const world=new Trie({useKeyHashing:true}),en={account:a(100),verifier:a(101),token:a(102),accountCodehash:h(201),verifierCodehash:h(202),tokenCodehash:h(203),slots};
  en.profile=hash(['bytes32','bytes32','address','bytes32'],[e.id('Phil.PQ.VerifierProfile.v1'),e.id('FIPS205.SLH-DSA-SHA2-128s.pure'),en.verifier,en.verifierCodehash]);
  const relay=relayAddress??a(103),empty=new Trie({useKeyHashing:true}),accounts=new Map();
  const rlpInt=n=>n===0n?'0x':e.toBeHex(n);
  for(const [addr,code,nonce,st] of [[en.account,en.accountCodehash,1n,storage],[en.verifier,en.verifierCodehash,1n,empty],[en.token,en.tokenCodehash,1n,empty],[relay,e.keccak256('0x'),4n,empty]]){
    const v={nonce,balance:10000n,storageHash:e.hexlify(st.root()),codeHash:code,st};accounts.set(addr,v);
    await world.put(e.getBytes(addr),e.getBytes(e.encodeRlp([rlpInt(nonce),rlpInt(v.balance),v.storageHash,code])));
  }
  const blocks=new Map(Array.from({length:11},(_,n)=>[String(n),{number:q(n),hash:h(300+n),stateRoot:e.hexlify(world.root()),timestamp:q(990+n)}]));
  const abi=['event TransferResult(bytes32 indexed digest,uint256 indexed nonce,bool success)','event SpendRevoked(bytes32 indexed digest,uint256 indexed oldNonce,uint256 newNonce)'];
  const trusted={chainId:'31337',genesisHash:h(300),relay,enrollment:en,abi};
  const operation={hash:h(500),digest:h(501),relay,relayNonce:'4',data:'0x1234',method:'transfer',request:{nonce:'7'}};
  const f={trusted,operation,signerCheckpoints:[{slot:0,number:'9',hash:h(309)},{slot:2,number:'9',hash:h(309)}],now:'1000',blocks,calls:[],receipt:null,tx:null,hook:null};
  f.rpc=async(method,args)=>{
    f.calls.push({method,args:structuredClone(args)});
    if(f.hook){const v=await f.hook(method,args);if(v!==undefined)return v;}
    if(method==='eth_chainId')return '0x7a69';
    if(method==='eth_getBlockByNumber')return structuredClone(blocks.get(args[0]==='latest'?'10':BigInt(args[0]).toString())||null);
    if(method==='eth_getTransactionReceipt')return structuredClone(f.receipt);
    if(method==='eth_getTransactionByHash')return structuredClone(f.tx);
    if(method==='eth_getProof'){
      const [addr,wanted]=args,v=accounts.get(addr);if(!v)throw Error('unknown fixture address');
      return {address:addr,nonce:q(v.nonce),balance:q(v.balance),storageHash:v.storageHash,codeHash:v.codeHash,accountProof:(await world.createProof(e.getBytes(addr))).map(e.hexlify),storageProof:await Promise.all(wanted.map(async key=>({key,value:q(addr===en.account?values[Number(BigInt(key))]:0n),proof:(await v.st.createProof(e.getBytes(key))).map(e.hexlify)})))};
    }
    throw Error('method not supported by read-only fixture: '+method);
  };
  f.include=(status,success=true)=>{
    const iface=new e.Interface(abi),event=iface.encodeEventLog(iface.getEvent('TransferResult'),[operation.digest,7n,success]);
    f.receipt={transactionHash:operation.hash,blockNumber:q(10),blockHash:h(310),status:q(status),logs:status?[{address:en.account,...event}]:[]};
    f.tx={hash:operation.hash,from:relay,to:en.account,nonce:q(4),input:operation.data,blockHash:h(310)};
  };
  return f;
}
module.exports={fixture,h};
