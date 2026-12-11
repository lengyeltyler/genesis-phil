// Persistent local-lab signer. Test-only KDF parameters and separately trusted witness.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const req=require('node:module').createRequire(path.join(__dirname,'../pq-01/package.json')),e=req('ethers');
const {review,confirm}=require('./review.cjs');
const json=x=>JSON.stringify(x),clone=x=>JSON.parse(json(x)),hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const NEED=(x,m)=>{if(!x)throw new Error(m);},schema='Phil.PQ16.EncryptedLabSigner.v1';
const N=32768,r=8,p=1;
async function algorithm(){return(await import(req.resolve('@noble/post-quantum/slh-dsa.js'))).slh_dsa_sha2_128s;}
function canonical(x){if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>json(k)+':'+canonical(x[k])).join(',')+'}';return json(x);}
function checkpointDigest(anchor){return e.keccak256(e.toUtf8Bytes('Phil.PQ08.Checkpoint.v1\n'+canonical(anchor)));}
async function validateUpdate(state,update,now){
 NEED(update&&Object.keys(update).sort().join(',')==='anchor,signature','checkpoint update format');const a=update.anchor;
 NEED(Object.keys(a).sort().join(',')==='checkpoint,enrollment,policy,schema','anchor fields');
 NEED(Object.keys(a.policy).sort().join(',')==='maxAgeSeconds,minimumBlockNumber','policy fields');
 NEED(a.schema==='Phil.PQ07.TrustedLabAnchor.v1'&&a.checkpoint.chainId==='31337','lab checkpoint');
 NEED(canonical(a.enrollment)===canonical(state.enrollment),'enrollment changed');
 NEED(a.policy.maxAgeSeconds===120&&a.policy.minimumBlockNumber===a.checkpoint.blockNumber,'checkpoint policy');
 const c=a.checkpoint,fields=['chainId','blockNumber','blockHash','stateRoot','timestamp'];NEED(Object.keys(c).sort().join(',')===fields.sort().join(','),'checkpoint fields');
 for(const n of ['chainId','blockNumber','timestamp'])NEED(typeof c[n]==='string'&&/^(0|[1-9][0-9]*)$/.test(c[n]),'checkpoint integer');
 for(const n of ['blockHash','stateRoot'])NEED(/^0x[0-9a-f]{64}$/.test(c[n]),'checkpoint hash');
 NEED(Number.isSafeInteger(now)&&now>=0&&BigInt(c.timestamp)<=BigInt(now)&&BigInt(now)-BigInt(c.timestamp)<=120n,'checkpoint freshness');
 const sph=await algorithm();NEED(sph.verify(e.getBytes(update.signature),e.getBytes(checkpointDigest(a)),e.getBytes(state.publisherKey),{context:e.toUtf8Bytes('Phil.PQ08.Checkpoint.v1')}),'checkpoint publisher signature');
 if(state.anchor){const old=state.anchor.checkpoint;NEED(BigInt(c.blockNumber)>=BigInt(old.blockNumber),'checkpoint rollback');
  if(c.blockNumber===old.blockNumber)NEED(canonical(a)===canonical(state.anchor),'conflicting checkpoint');
  else NEED(BigInt(c.timestamp)>=BigInt(old.timestamp),'checkpoint time rollback');}
 return clone(a);
}
function checkPaths(paths){NEED(path.resolve(paths.state)!==path.resolve(paths.witness),'distinct state/witness required');}
function readLimited(file){const st=fs.lstatSync(file);NEED(st.isFile()&&!st.isSymbolicLink()&&st.size<=2*1024*1024,'state file type/size');return fs.readFileSync(file);}
function atomic(file,bytes){
 const dir=path.dirname(file);fs.mkdirSync(dir,{recursive:true,mode:0o700});const tmp=file+'.tmp-'+crypto.randomBytes(12).toString('hex');let fd;
 try{fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(tmp,file);const d=fs.openSync(dir,'r');try{fs.fsyncSync(d);}finally{fs.closeSync(d);}}
 finally{if(fd!==undefined)fs.closeSync(fd);if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
}
function seal(state,password){
 NEED(typeof password==='string'&&password.length>=16,'lab password too short');
 const header={schema,kdf:{name:'scrypt',N,r,p},salt:crypto.randomBytes(16).toString('hex'),iv:crypto.randomBytes(12).toString('hex')};
 const key=crypto.scryptSync(password,Buffer.from(header.salt,'hex'),32,{N,r,p,maxmem:64*1024*1024});let plain;
 try{plain=Buffer.from(json(state));const c=crypto.createCipheriv('aes-256-gcm',key,Buffer.from(header.iv,'hex'));c.setAAD(Buffer.from(canonical(header)));const ciphertext=Buffer.concat([c.update(plain),c.final()]);return Buffer.from(json({...header,ciphertext:ciphertext.toString('hex'),tag:c.getAuthTag().toString('hex')}));}
 finally{key.fill(0);if(plain)plain.fill(0);}
}
function unseal(data,password){
 const b=JSON.parse(data);NEED(Object.keys(b).sort().join(',')==='ciphertext,iv,kdf,salt,schema,tag','backup fields');NEED(b.schema===schema&&canonical(b.kdf)===canonical({name:'scrypt',N,r,p}),'backup/KDF version');
 for(const [field,n]of [['salt',16],['iv',12],['tag',16]])NEED(new RegExp('^[0-9a-f]{'+n*2+'}$').test(b[field]),'backup encoding');
 NEED(typeof b.ciphertext==='string'&&/^(?:[0-9a-f]{2})+$/.test(b.ciphertext)&&b.ciphertext.length<=2*1024*1024,'ciphertext encoding');
 const key=crypto.scryptSync(password,Buffer.from(b.salt,'hex'),32,{N,r,p,maxmem:64*1024*1024});let plain;
 try{const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(b.iv,'hex'));d.setAAD(Buffer.from(canonical({schema:b.schema,kdf:b.kdf,salt:b.salt,iv:b.iv})));d.setAuthTag(Buffer.from(b.tag,'hex'));plain=Buffer.concat([d.update(Buffer.from(b.ciphertext,'hex')),d.final()]);return JSON.parse(plain);}
 finally{key.fill(0);if(plain)plain.fill(0);}
}
function load(paths,password){const data=readLimited(paths.state),w=JSON.parse(readLimited(paths.witness));NEED(w.schema==='Phil.PQ16.Witness.v1'&&w.ciphertextHash===hash(data),'state/witness mismatch');const state=unseal(data,password);NEED(state.schema==='Phil.PQ16.LabState.v1'&&Number.isSafeInteger(state.revision)&&state.revision>=0,'state version/revision');NEED(state.id===w.id&&state.revision===w.revision,'witness revision');return state;}
function store(paths,state,password){const data=seal(state,password);NEED(data.length<=2*1024*1024,'signer state capacity');atomic(paths.state,data);atomic(paths.witness,Buffer.from(json({schema:'Phil.PQ16.Witness.v1',id:state.id,revision:state.revision,ciphertextHash:hash(data)})));}
async function locked(paths,fn){checkPaths(paths);fs.mkdirSync(path.dirname(paths.state),{recursive:true,mode:0o700});const file=paths.state+'.lock';let fd;
 try{fd=fs.openSync(file,'wx',0o600);fs.writeFileSync(fd,String(process.pid));return await fn();}finally{if(fd!==undefined){fs.closeSync(fd);fs.unlinkSync(file);}}}
async function create(paths,password,{secretKey,publicKey,publisherKey,update},now){return locked(paths,async()=>{
 NEED(!fs.existsSync(paths.state)&&!fs.existsSync(paths.witness),'signer already exists');
 const sph=await algorithm(),challenge=crypto.randomBytes(32),sig=sph.sign(challenge,secretKey,{context:e.toUtf8Bytes('Phil.PQ08.EnrollmentTest.v1')});NEED(sph.verify(sig,challenge,publicKey,{context:e.toUtf8Bytes('Phil.PQ08.EnrollmentTest.v1')}),'key pair mismatch');
 const state={schema:'Phil.PQ16.LabState.v1',id:crypto.randomBytes(16).toString('hex'),revision:0,publicKey:e.hexlify(publicKey),secretKey:e.hexlify(secretKey),publisherKey:e.hexlify(publisherKey),enrollment:clone(update.anchor.enrollment),anchor:null,floor:{epoch:"0",nonce:"0"},intents:{}};
 try{state.anchor=await validateUpdate(state,update,now);store(paths,state,password);return {publicKey:state.publicKey,id:state.id};}finally{state.secretKey=null;}
 });}
async function updateCheckpoint(paths,password,update,now){return locked(paths,async()=>{const state=load(paths,password);try{const a=await validateUpdate(state,update,now);if(canonical(a)!==canonical(state.anchor)){state.anchor=a;state.revision++;store(paths,state,password);}return {revision:state.revision,block:state.anchor.checkpoint.blockNumber};}finally{state.secretKey=null;}});}
async function inspect(paths,password){return locked(paths,async()=>{const state=load(paths,password);try{return {publicKey:state.publicKey,revision:state.revision,block:state.anchor.checkpoint.blockNumber,intents:Object.keys(state.intents).length,floor:clone(state.floor)};}finally{state.secretKey=null;}});}
async function signOperation(kind,paths,password,packet,ask,clock=()=>Math.floor(Date.now()/1000),fault){return locked(paths,async()=>{
 NEED(packet.schema===(kind==='revoke'?'Phil.PQ09.RevokeRequest.v1':'Phil.PQ07.ReviewRequest.v1'),'operation/schema mismatch');
 const state=load(paths,password);let sk;
 try{
  const reviewed=await review(packet,state.anchor,clock());const slot=reviewed.keys.indexOf(state.publicKey);NEED(slot>=0,'signer not in proved current keys');NEED(reviewed.context===(kind==='revoke'?'Phil.PQ.SpendRevoke.v1':'Phil.PQ.Transfer.v1'),'operation/context mismatch');const epoch=BigInt(reviewed.request.epoch),nonce=BigInt(reviewed.request.nonce);
  NEED(state.floor&&/^(0|[1-9][0-9]*)$/.test(state.floor.epoch)&&/^(0|[1-9][0-9]*)$/.test(state.floor.nonce),'signer floor format');
  const floorEpoch=BigInt(state.floor.epoch),floorNonce=BigInt(state.floor.nonce);
  NEED(epoch>floorEpoch||(epoch===floorEpoch&&nonce>=floorNonce),'proven epoch/nonce below retained floor');
  const suffix=reviewed.request.epoch+':'+reviewed.request.nonce,id=(kind==='revoke'?'revoke:':'transfer:')+suffix;
  if(kind==='transfer')NEED(!state.intents['revoke:'+suffix],'revocation requested; refresh confirmed spending nonce');
  const prior=state.intents[id];if(kind==='transfer')NEED(!prior||prior.digest===reviewed.digest,'conflicting signature at epoch/nonce');
  const answer=await ask(reviewed.display,reviewed.digest);confirm(reviewed,answer,clock());
  // Only a fully reviewed storage proof may advance the floor. Never use an unverified RPC claim.
  let changed=false;
  if(epoch>floorEpoch||nonce>floorNonce){
   for(const key of Object.keys(state.intents)){const match=/^(transfer|revoke):(0|[1-9][0-9]*):(0|[1-9][0-9]*)$/.exec(key);NEED(match,'intent key format');const ep=BigInt(match[2]),nn=BigInt(match[3]);if(ep<epoch||(ep===epoch&&nn<nonce)){delete state.intents[key];changed=true;}}
   state.floor={epoch:epoch.toString(),nonce:nonce.toString()};changed=true;
  }
  if(prior?.digest===reviewed.digest&&prior.response){if(changed){state.revision++;store(paths,state,password);}return clone(prior.response);}
  // Renewing a revocation changes its window, not its effect. Retain one revocation latch and latest response.
  state.intents[id]={digest:reviewed.digest};state.revision++;store(paths,state,password);
  if(fault==='after-intent')throw new Error('simulated interruption after durable intent');
  const sph=await algorithm();sk=e.getBytes(state.secretKey);const sig=sph.sign(e.getBytes(reviewed.digest),sk,{context:e.toUtf8Bytes(reviewed.context)});
  NEED(sph.verify(sig,e.getBytes(reviewed.digest),e.getBytes(state.publicKey),{context:e.toUtf8Bytes(reviewed.context)}),'local signature verification');
  const response={schema:'Phil.PQ09.SignatureResponse.v1',account:reviewed.account,publicKey:state.publicKey,slot,digest:reviewed.digest,context:reviewed.context,signature:e.hexlify(sig)};
  state.intents[id].response=response;state.revision++;store(paths,state,password);
  if(fault==='after-response')throw new Error('simulated interruption after durable response');
  return clone(response);
 }finally{if(sk)sk.fill(0);state.secretKey=null;}
 });}
async function backup(paths,password,destination){return locked(paths,async()=>{const state=load(paths,password);try{NEED(!fs.existsSync(destination),'backup exists');atomic(destination,readLimited(paths.state));return {revision:state.revision,publicKey:state.publicKey};}finally{state.secretKey=null;}});}
async function restore(paths,password,source){return locked(paths,async()=>{NEED(!fs.existsSync(paths.state),'restore requires absent state');const data=readLimited(source),state=unseal(data,password),w=JSON.parse(readLimited(paths.witness));try{NEED(w.schema==='Phil.PQ16.Witness.v1'&&state.schema==='Phil.PQ16.LabState.v1'&&w.id===state.id&&w.revision===state.revision&&w.ciphertextHash===hash(data),'backup not current against witness');atomic(paths.state,data);return {revision:state.revision,publicKey:state.publicKey};}finally{state.secretKey=null;}});}
const signTransfer=(...args)=>signOperation('transfer',...args);
const signRevocation=(...args)=>signOperation('revoke',...args);
module.exports={checkpointDigest,create,updateCheckpoint,inspect,signTransfer,signRevocation,backup,restore};
