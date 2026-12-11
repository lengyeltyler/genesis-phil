// Proof helpers copied from PQ-16 review.cjs; isolated PQ-18 use. No signing or network calls.
const path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.join(__dirname,'../pq-01/package.json')),e=req('ethers');
const {Trie}=require('../pq-07/node_modules/@ethereumjs/trie');
const Z=e.ZeroHash,ZA=e.ZeroAddress,abi=e.AbiCoder.defaultAbiCoder(),H=e.id,hash=(t,v)=>e.keccak256(abi.encode(t,v));
function need(ok,label){if(!ok)throw new Error(label);}
function exact(obj,names,label){need(obj&&typeof obj==='object'&&!Array.isArray(obj),label);need(Object.keys(obj).sort().join('|')===[...names].sort().join('|'),label+' fields');}
function uint(s,bits=256){need(typeof s==='string'&&/^(0|[1-9][0-9]*)$/.test(s),'canonical unsigned integer');const n=BigInt(s);need(n<(1n<<BigInt(bits)),'integer range');return n;}
function bytes(s,len){need(typeof s==='string'&&new RegExp('^0x[0-9a-fA-F]{'+len*2+'}$').test(s),'hex width');return s.toLowerCase();}
const address=s=>bytes(s,20),word=s=>bytes(s,32),quantity=s=>{need(typeof s==='string'&&/^0x[0-9a-fA-F]+$/.test(s),'RPC quantity');return BigInt(s);};
function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}
function nodes(p){need(Array.isArray(p)&&p.length<=64,'proof node count');return p.map(n=>{need(typeof n==='string'&&/^0x(?:[0-9a-fA-F]{2})*$/.test(n)&&n.length<=32770,'proof node bytes');return e.getBytes(n);});}
async function accountProof(root,expectedAddress,p,slots){
 exact(p,['address','balance','codeHash','nonce','storageHash','accountProof','storageProof'],'RPC proof');need(address(p.address)===address(expectedAddress),'proof address');
 const trie=new Trie({useKeyHashing:true});const raw=await trie.verifyProof(e.getBytes(word(root)),e.getBytes(address(expectedAddress)),nodes(p.accountProof));need(raw!==null,'missing account');
 const a=e.decodeRlp(e.hexlify(raw));need(Array.isArray(a)&&a.length===4&&!a.some(Array.isArray),'account RLP');
 const number=x=>x==='0x'?0n:BigInt(x),balance=number(a[1]),nonce=number(a[0]),storageRoot=word(a[2]),codehash=word(a[3]);
 need(balance===quantity(p.balance)&&nonce===quantity(p.nonce)&&storageRoot===word(p.storageHash)&&codehash===word(p.codeHash),'account fields differ from proof');
 need(Array.isArray(p.storageProof)&&p.storageProof.length===slots.length,'storage proof coverage');const values={};
 for(const slot of slots){const target=BigInt(slot),matching=p.storageProof.filter(x=>quantity(x.key)===target);need(matching.length===1,'missing/duplicate slot');const s=matching[0];exact(s,['key','value','proof'],'storage proof');
  const value=await trie.verifyProof(e.getBytes(storageRoot),e.getBytes(e.toBeHex(target,32)),nodes(s.proof));let n=0n;if(value!==null){const decoded=e.decodeRlp(e.hexlify(value));need(typeof decoded==='string','storage RLP');n=decoded==='0x'?0n:BigInt(decoded);}
  need(n===quantity(s.value),'storage value differs from proof');values[slot]=n;
 }
 return {balance,nonce,codehash,values};
}

module.exports={accountProof,freeze,uint,word,address,quantity};
