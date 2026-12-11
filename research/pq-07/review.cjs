// Local-chain proof-backed review prototype. No network calls or private-key handling.
const path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.join(__dirname,'../pq-01/package.json')),e=req('ethers');
const {Trie}=require('@ethereumjs/trie');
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
 return {balance,codehash,values};
}
const checkpointFields=['chainId','blockNumber','blockHash','stateRoot','timestamp'];
const stateNames=['key0','key1','key2','epoch','controlNonce','pendingId','pendingConfig','readyAt','entered','spendNonce'];
const requestFields=['epoch','nonce','validAfter','validUntil','asset','recipient','amount','feeRecipient','fee','assetGas','feeGas'];
const claimsFields=['keys','epoch','controlNonce','spendNonce','pendingId','pendingConfig','readyAt','profile','verifier','verifierCodehash','token','tokenCodehash','ethBalance','tokenBalance'];
const verified=new WeakSet(),approved=new WeakSet();
function freshness(anchor,now){need(Number.isSafeInteger(now)&&now>=0,'trusted clock');const stamp=Number(uint(anchor.checkpoint.timestamp,64));need(stamp<=now && now-stamp<=anchor.policy.maxAgeSeconds,'stale/future checkpoint');need(uint(anchor.checkpoint.blockNumber)>=uint(anchor.policy.minimumBlockNumber),'checkpoint rollback');}
async function review(packet,anchor,now=Math.floor(Date.now()/1000)){
 need(Buffer.byteLength(JSON.stringify(packet))<=2*1024*1024,'request size');
 exact(packet,['schema','checkpoint','claims','proofs','request'],'packet');need(packet.schema==='Phil.PQ07.ReviewRequest.v1','request schema');
 exact(anchor,['schema','checkpoint','policy','enrollment'],'trusted anchor');need(anchor.schema==='Phil.PQ07.TrustedLabAnchor.v1','anchor schema');
 exact(anchor.checkpoint,checkpointFields,'anchor checkpoint');exact(packet.checkpoint,checkpointFields,'packet checkpoint');
 exact(anchor.policy,['maxAgeSeconds','minimumBlockNumber'],'policy');need(Number.isInteger(anchor.policy.maxAgeSeconds)&&anchor.policy.maxAgeSeconds>0&&anchor.policy.maxAgeSeconds<=300,'freshness policy');
 for(const field of checkpointFields)need(packet.checkpoint[field]===anchor.checkpoint[field],'checkpoint mismatch: '+field);
 need(anchor.checkpoint.chainId==='31337','local chain only');uint(anchor.checkpoint.blockNumber);word(anchor.checkpoint.blockHash);word(anchor.checkpoint.stateRoot);freshness(anchor,now);
 const enroll=anchor.enrollment;exact(enroll,['account','accountCodehash','verifier','verifierCodehash','profile','token','tokenCodehash','slots','tokenBalanceSlot'],'enrollment');exact(enroll.slots,stateNames,'storage layout');
 for(const s of Object.values(enroll.slots))uint(s);need(new Set(Object.values(enroll.slots)).size===stateNames.length,'duplicate layout slot');
 exact(packet.proofs,['account','verifier','token'],'proof set');const root=anchor.checkpoint.stateRoot;
 const ap=await accountProof(root,enroll.account,packet.proofs.account,Object.values(enroll.slots));need(ap.codehash===word(enroll.accountCodehash),'account build mismatch');
 const vp=await accountProof(root,enroll.verifier,packet.proofs.verifier,[]);need(vp.codehash===word(enroll.verifierCodehash),'verifier codehash mismatch');
 const tokenSlot=hash(['address','uint256'],[address(enroll.account),uint(enroll.tokenBalanceSlot)]);
 const tp=await accountProof(root,enroll.token,packet.proofs.token,[BigInt(tokenSlot).toString()]);need(tp.codehash===word(enroll.tokenCodehash),'token codehash mismatch');
 const val=name=>ap.values[enroll.slots[name]],keys=[0,1,2].map(i=>e.toBeHex(val('key'+i),32));need(keys.every(x=>x!==Z)&&new Set(keys).size===3,'invalid enrolled keys');
 const profile=hash(['bytes32','bytes32','address','bytes32'],[H('Phil.PQ.VerifierProfile.v1'),H('FIPS205.SLH-DSA-SHA2-128s.pure'),address(enroll.verifier),word(enroll.verifierCodehash)]);need(profile===word(enroll.profile),'profile mismatch');
 const derived={keys,epoch:val('epoch').toString(),controlNonce:val('controlNonce').toString(),spendNonce:val('spendNonce').toString(),pendingId:e.toBeHex(val('pendingId'),32),pendingConfig:e.toBeHex(val('pendingConfig'),32),readyAt:val('readyAt').toString(),profile,verifier:address(enroll.verifier),verifierCodehash:word(enroll.verifierCodehash),token:address(enroll.token),tokenCodehash:word(enroll.tokenCodehash),ethBalance:ap.balance.toString(),tokenBalance:tp.values[BigInt(tokenSlot).toString()].toString()};
 exact(packet.claims,claimsFields,'claims');for(const k of claimsFields)need(JSON.stringify(packet.claims[k])===JSON.stringify(derived[k]),'unproven claim: '+k);
 need(val('pendingId')===0n&&val('pendingConfig')===0n&&val('readyAt')===0n,'pending control change freezes transfers');need(val('entered')===0n,'unexpected account lock');
 exact(packet.request,requestFields,'transfer');const s={...packet.request};
 for(const n of ['epoch','nonce','amount','fee'])uint(s[n]);for(const n of ['validAfter','validUntil'])uint(s[n],64);for(const n of ['assetGas','feeGas'])uint(s[n],32);
 for(const n of ['asset','recipient','feeRecipient'])s[n]=address(s[n]);
 need(s.epoch===derived.epoch&&s.nonce===derived.spendNonce,'stale epoch/nonce');
 need(uint(s.validAfter)<=BigInt(now)&&BigInt(now)<=uint(s.validUntil)&&uint(s.validUntil)-uint(s.validAfter)<=3600n,'request validity window');
 need(s.asset===ZA||s.asset===derived.token,'unsupported asset');need(s.recipient!==ZA&&s.recipient!==address(enroll.account)&&uint(s.amount)>0n,'recipient/amount');
 need(uint(s.assetGas)>=10000n&&uint(s.assetGas)<=500000n&&uint(s.feeGas)>=10000n&&uint(s.feeGas)<=100000n,'gas bounds');
 need(uint(s.fee)===0n?s.feeRecipient===ZA:(s.feeRecipient!==ZA&&s.feeRecipient!==address(enroll.account)),'fee recipient');
 need(ap.balance>=uint(s.fee)+(s.asset===ZA?uint(s.amount):0n),'insufficient proven ETH');if(s.asset!==ZA)need(uint(derived.tokenBalance)>=uint(s.amount),'insufficient proven token balance');
 const config=hash(['bytes32','bytes32','bytes32[3]'],[H('Phil.PQ.Configuration.v1'),profile,keys]);
 const payload=hash(['bytes32','address','bytes32','address','uint256','address','uint256','uint32','uint32'],[H('Phil.PQ.TransferPayload.v1'),s.asset,s.asset===ZA?Z:derived.tokenCodehash,s.recipient,s.amount,s.feeRecipient,s.fee,s.assetGas,s.feeGas]);
 const digest=hash(['bytes32','uint256','address','bytes32','uint256','uint8','uint256','uint64','uint64','uint8','bytes32'],[H('Phil.PQ.TransferEnvelope.v1'),31337,address(enroll.account),config,s.epoch,2,s.nonce,s.validAfter,s.validUntil,1,payload]);
 const text=['PHIL — LOCAL LAB TRANSFER REVIEW','Proofs checked against a separately trusted checkpoint; not a mainnet finality check.',
  'Network: local lab (31337)','Account: '+address(enroll.account),'Checkpoint: '+anchor.checkpoint.blockNumber+' / '+anchor.checkpoint.blockHash,
  'State root: '+root,'Checkpoint time (Unix seconds): '+anchor.checkpoint.timestamp,
  'Action: transfer '+(s.asset===ZA?'ETH':'pinned lab ERC-20'),'Asset address: '+s.asset,
  'Recipient: '+s.recipient,'Amount (raw '+(s.asset===ZA?'wei':'token units')+'): '+s.amount,
  ...(s.asset===ZA?['Amount (ETH): '+e.formatEther(s.amount)]:[]),
  'Relay fee (wei): '+s.fee,'Fee beneficiary: '+s.feeRecipient,'Signed call gas: asset '+s.assetGas+', fee '+s.feeGas,
  'Epoch: '+s.epoch+'; spending nonce: '+s.nonce+'; control nonce: '+derived.controlNonce,
  'Acceptance window (Unix seconds, inclusive): '+s.validAfter+' to '+s.validUntil,
  'Pending control change: none','Profile: '+profile,'Verifier: '+derived.verifier,'Verifier codehash: '+derived.verifierCodehash,
  'Account codehash: '+enroll.accountCodehash,'Token codehash: '+derived.tokenCodehash,
  ...keys.map((k,i)=>'Enrolled key '+i+': '+k),
  'Proven balances: '+derived.ethBalance+' wei; '+derived.tokenBalance+' raw token units',
  'Signing context: Phil.PQ.Transfer.v1','Digest: '+digest,
  'Asset failure consumes spending nonce and pays no fee. Fee failure reverts the whole operation.',
  'Control nonce invalidation does not revoke this spending request.',
  'Review approval is NOT a signature or a submitted transaction.'].join('\n');
 const result=freeze({digest,context:'Phil.PQ.Transfer.v1',request:s,account:address(enroll.account),keys,display:text,checkpoint:{...anchor.checkpoint},policy:{...anchor.policy},reviewedAt:now});verified.add(result);return result;
}
function confirm(result,typed,now=Math.floor(Date.now()/1000)){
 need(verified.has(result)&&!approved.has(result),'unknown/already approved review');freshness(result,now);need(now>=result.reviewedAt&&BigInt(now)<=uint(result.request.validUntil),'review expired');
 need(typed==='APPROVE '+result.digest,'confirmation mismatch');approved.add(result);
 return freeze({schema:'Phil.PQ07.LocalReviewReceipt.v1',digest:result.digest,context:result.context,account:result.account,checkpointHash:result.checkpoint.blockHash,approvedAt:now,status:'reviewed, not signed or submitted'});
}
module.exports={review,confirm};
