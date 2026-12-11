'use strict';
// Test-only disposable encrypted records; placeholder inner signatures, no SLH signing.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const F=require('./evidence-files.cjs'),{canonical}=require('./signer-codec.cjs'),D=require('../pq-16/storage.cjs'),E=require('./evidence-encoding.cjs');
const {fixture,h}=require('./fixtures.cjs');

async function create(root){
 let fx;
function write(file,obj){fs.writeFileSync(file,JSON.stringify(obj),{mode:0o600});}
// Fixture encryption matches the existing signer format; no SLH-DSA signing/keygen.
function saveSigner(slot){const s=fx.states[slot],password=fx.signerPasswords[slot],header={schema:'Phil.PQ16.EncryptedLabSigner.v1',kdf:{name:'scrypt',N:32768,r:8,p:1},salt:crypto.randomBytes(16).toString('hex'),iv:crypto.randomBytes(12).toString('hex')},key=crypto.scryptSync(password,Buffer.from(header.salt,'hex'),32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
  const c=crypto.createCipheriv('aes-256-gcm',key,Buffer.from(header.iv,'hex'));c.setAAD(Buffer.from(canonical(header)));const b=Buffer.from(JSON.stringify({...header,ciphertext:Buffer.concat([c.update(JSON.stringify(s)),c.final()]).toString('hex'),tag:c.getAuthTag().toString('hex')}));key.fill(0);fs.writeFileSync(fx.paths(slot).state,b,{mode:0o600});write(fx.paths(slot).witness,{schema:'Phil.PQ16.Witness.v1',id:s.id,revision:s.revision,ciphertextHash:F.sha(b)});}
function saveOp(op){write(path.join(fx.dir,'operations',op.id+'.json'),D.seal({schema:'Phil.PQ16.Operation.v1',sessionId:fx.binding.sessionId,enrollment:fx.binding.enrollment,operation:op},fx.password));}
function index(n){write(path.join(fx.dir,'operations-index.json'),D.seal({schema:'Phil.PQ16.OperationIndex.v1',sessionId:fx.binding.sessionId,count:n},fx.password));}
async function build(root){const relay=E.e.Wallet.createRandom(),source=await fixture({relayAddress:relay.address.toLowerCase()}),dir=path.join(root,'session');fs.mkdirSync(dir,{mode:0o700});for(const sub of ['operations','journal','signers','signers/state','signers/witness'])fs.mkdirSync(path.join(dir,sub),{mode:0o700});
  const keys=[h(1),h(2),h(3)],enrollment=source.trusted.enrollment;
  const spend='tuple(uint256 epoch,uint256 nonce,uint64 validAfter,uint64 validUntil,address asset,address recipient,uint256 amount,address feeRecipient,uint256 fee,uint32 assetGas,uint32 feeGas)',rev='tuple(uint256 epoch,uint256 nonce,uint64 validAfter,uint64 validUntil)';
  const abi=JSON.parse(new E.e.Interface([...source.trusted.abi,`function transfer(${spend} s,uint8[2] slots,bytes[2] sigs) returns (bool)`,`function revokeSpend(${rev} s,uint8[2] slots,bytes[2] sigs)`]).formatJson());
  const trusted={chainId:'31337',genesisHash:source.trusted.genesisHash,account:enrollment.account,accountCodehash:enrollment.accountCodehash,relay:relay.address.toLowerCase(),abi};
  const binding={schema:'Phil.PQ16.Session.v1',sessionId:crypto.randomBytes(32).toString('hex'),keys,enrollment,trusted},password=crypto.randomBytes(24).toString('hex'),signerPasswords={0:crypto.randomBytes(24).toString('hex'),2:crypto.randomBytes(24).toString('hex')};
  const request={epoch:'0',nonce:'7',validAfter:'999',validUntil:'1100',asset:E.e.ZeroAddress,recipient:E.e.getAddress('0x'+'11'.repeat(20)).toLowerCase(),amount:'1000',feeRecipient:E.e.ZeroAddress,fee:'0',assetGas:'200000',feeGas:'50000'};
  const env={chain:31337,account:enrollment.account,profile:enrollment.profile,keys,tokenCodehash:enrollment.tokenCodehash},digest=E.transfer(env,request).digest,op={id:'1',kind:'transfer',state:'reviewed',request,digest,context:E.spendContext,signatures:[]};
  const states={};for(const slot of [0,2])states[slot]={schema:'Phil.PQ16.LabState.v1',id:crypto.randomBytes(16).toString('hex'),revision:3,publicKey:keys[slot],secretKey:'synthetic-secret-never-return',publisherKey:h(100),enrollment,anchor:{schema:'Phil.PQ07.TrustedLabAnchor.v1',enrollment,checkpoint:{chainId:'31337',blockNumber:'9',blockHash:h(309),stateRoot:h(400),timestamp:'999'}},floor:{epoch:'0',nonce:'7'},intents:{'transfer:0:7':{digest}}};
  return {source,dir,binding,password,signerPasswords,states,op,relay,env,paths:slot=>({state:path.join(dir,'signers/state',slot+'.json'),witness:path.join(dir,'signers/witness',slot+'.json')})};
}

 fx=await build(root);write(path.join(fx.dir,'metadata.json'),fx.binding);index(1);saveOp(fx.op);saveSigner(0);saveSigner(2);
 async function journal(slots=[0,2]){
  const data=new E.e.Interface(fx.binding.trusted.abi).encodeFunctionData('transfer',[fx.op.request,slots,['0x11','0x22']]);
  const raw=await fx.relay.signTransaction({type:0,chainId:31337,nonce:4,gasLimit:16777216,gasPrice:1,to:fx.binding.enrollment.account,data});
  const j={schema:'Phil.PQ11.SubmissionJournal.v1',binding:fx.binding.trusted,raw,hash:E.e.keccak256(raw),data,method:'transfer',request:fx.op.request,digest:fx.op.digest,state:'submission_unknown',observed:false,receipt:null};
  write(path.join(fx.dir,'journal/1.json'),j);return j;
 }
 fx.journal=await journal();return {...fx,saveSigner,saveOp,index,write,journalWithSlots:journal};
}
module.exports={create};
