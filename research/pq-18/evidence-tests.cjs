'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {querySigner,withSignerQueries}=require('./signer-intent.cjs'),{inspectEvidence}=require('./coordinator-evidence.cjs'),F=require('./evidence-files.cjs'),{canonical}=require('./signer-codec.cjs');
const D=require('../pq-16/storage.cjs'),L=require('../pq-17/lock.cjs'),E=require('./evidence-encoding.cjs'),{decide}=require('./decision.cjs');
const {fixture,h}=require('./fixtures.cjs');
const checks=[];let fx;
function write(file,obj){fs.writeFileSync(file,JSON.stringify(obj),{mode:0o600});}
// Fixture encryption matches the existing signer format; no SLH-DSA signing/keygen.
function saveSigner(slot){const s=fx.states[slot],password=fx.signerPasswords[slot],header={schema:'Phil.PQ16.EncryptedLabSigner.v1',kdf:{name:'scrypt',N:32768,r:8,p:1},salt:crypto.randomBytes(16).toString('hex'),iv:crypto.randomBytes(12).toString('hex')},key=crypto.scryptSync(password,Buffer.from(header.salt,'hex'),32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
  const c=crypto.createCipheriv('aes-256-gcm',key,Buffer.from(header.iv,'hex'));c.setAAD(Buffer.from(canonical(header)));const b=Buffer.from(JSON.stringify({...header,ciphertext:Buffer.concat([c.update(JSON.stringify(s)),c.final()]).toString('hex'),tag:c.getAuthTag().toString('hex')}));key.fill(0);fs.writeFileSync(fx.paths(slot).state,b,{mode:0o600});write(fx.paths(slot).witness,{schema:'Phil.PQ16.Witness.v1',id:s.id,revision:s.revision,ciphertextHash:F.sha(b)});}
function saveOp(op){write(path.join(fx.dir,'operations',op.id+'.json'),D.seal({schema:'Phil.PQ16.Operation.v1',sessionId:fx.binding.sessionId,enrollment:fx.binding.enrollment,operation:op},fx.password));}
function index(n){write(path.join(fx.dir,'operations-index.json'),D.seal({schema:'Phil.PQ16.OperationIndex.v1',sessionId:fx.binding.sessionId,count:n},fx.password));}
function query(slot=0,over={}){return {slot,paths:fx.paths(slot),password:fx.signerPasswords[slot],publicKey:fx.binding.keys[slot],enrollment:fx.binding.enrollment,epoch:'0',nonce:'7',...over};}
function scan(over={}){return inspectEvidence({directory:fx.dir,password:fx.password,binding:fx.binding,epoch:'0',nonce:'7',signerPasswords:fx.signerPasswords,...over});}
function bytes(){const out={};function walk(d){for(const n of fs.readdirSync(d)){const p=path.join(d,n),st=fs.lstatSync(p);if(st.isDirectory())walk(p);else if(st.isSymbolicLink())out[p]=fs.readlinkSync(p);else out[p]=F.sha(fs.readFileSync(p));}}walk(fx.dir);return out;}
async function test(name,fn){const before=bytes();await fn();assert.deepEqual(bytes(),before,'query changed fixture files: '+name);checks.push(name);console.log('PASS '+name);}
async function build(root){const source=await fixture(),dir=path.join(root,'session');fs.mkdirSync(dir,{mode:0o700});for(const sub of ['operations','journal','signers','signers/state','signers/witness'])fs.mkdirSync(path.join(dir,sub),{mode:0o700});
  const keys=[h(1),h(2),h(3)],relay=E.e.Wallet.createRandom(),enrollment=source.trusted.enrollment;
  const spend='tuple(uint256 epoch,uint256 nonce,uint64 validAfter,uint64 validUntil,address asset,address recipient,uint256 amount,address feeRecipient,uint256 fee,uint32 assetGas,uint32 feeGas)',rev='tuple(uint256 epoch,uint256 nonce,uint64 validAfter,uint64 validUntil)';
  const abi=JSON.parse(new E.e.Interface([`function transfer(${spend} s,uint8[2] slots,bytes[2] sigs) returns (bool)`,`function revokeSpend(${rev} s,uint8[2] slots,bytes[2] sigs)`]).formatJson());
  const trusted={chainId:'31337',genesisHash:source.trusted.genesisHash,account:enrollment.account,accountCodehash:enrollment.accountCodehash,relay:relay.address.toLowerCase(),abi};
  const binding={schema:'Phil.PQ16.Session.v1',sessionId:crypto.randomBytes(32).toString('hex'),keys,enrollment,trusted},password=crypto.randomBytes(24).toString('hex'),signerPasswords={0:crypto.randomBytes(24).toString('hex'),2:crypto.randomBytes(24).toString('hex')};
  const request={epoch:'0',nonce:'7',validAfter:'999',validUntil:'1100',asset:E.e.ZeroAddress,recipient:E.e.getAddress('0x'+'11'.repeat(20)).toLowerCase(),amount:'1000',feeRecipient:E.e.ZeroAddress,fee:'0',assetGas:'200000',feeGas:'50000'};
  const env={chain:31337,account:enrollment.account,profile:enrollment.profile,keys,tokenCodehash:enrollment.tokenCodehash},digest=E.transfer(env,request).digest,op={id:'1',kind:'transfer',state:'reviewed',request,digest,context:E.spendContext,signatures:[]};
  const states={};for(const slot of [0,2])states[slot]={schema:'Phil.PQ16.LabState.v1',id:crypto.randomBytes(16).toString('hex'),revision:3,publicKey:keys[slot],secretKey:'synthetic-secret-never-return',publisherKey:h(100),enrollment,anchor:{schema:'Phil.PQ07.TrustedLabAnchor.v1',enrollment,checkpoint:{chainId:'31337',blockNumber:'9',blockHash:h(309),stateRoot:h(400),timestamp:'999'}},floor:{epoch:'0',nonce:'7'},intents:{'transfer:0:7':{digest}}};
  return {dir,binding,password,signerPasswords,states,op,relay,env,paths:slot=>({state:path.join(dir,'signers/state',slot+'.json'),witness:path.join(dir,'signers/witness',slot+'.json')})};
}
(async()=>{const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'phil-pq18-evidence-'));fs.chmodSync(root,0o700);
try{
  fx=await build(root);write(path.join(fx.dir,'metadata.json'),fx.binding);index(1);saveOp(fx.op);saveSigner(0);saveSigner(2);
  await test('locked signer query returns digest/floor/checkpoint without secret or signature',async()=>{const q=await querySigner(query());assert.equal(q.transferDigest,fx.op.digest);assert.equal(q.revision,'3');assert.equal(q.coverage,'retained_or_never_used');assert.equal(q.revocation,false);assert(Object.isFrozen(q.floor));const out=JSON.stringify(q);assert(!out.includes('synthetic-secret')&&!out.includes('signature')&&!out.includes(fx.signerPasswords[0]));});
  await test('never-used nonce is distinct from pruned history',async()=>{const q=await querySigner(query(0,{nonce:'8'}));assert(q.retained);assert.equal(q.transferDigest,null);});
  await test('below-floor nonce reports incomplete retention',async()=>{const q=await querySigner(query(0,{nonce:'6'}));assert.equal(q.retained,false);assert.equal(q.coverage,'pruned');});
  await test('wrong signer password refuses without mutation',async()=>{await assert.rejects(querySigner(query(0,{password:'incorrect-password-for-fixture'})));});
  await test('wrong public enrollment refuses',async()=>{await assert.rejects(querySigner(query(0,{publicKey:h(99)})));});
  await test('multi-signer snapshot holds both locks through the callback',async()=>{await withSignerQueries([query(0),query(2)],async answers=>{assert.equal(answers.length,2);await assert.rejects(querySigner(query(0)));await assert.rejects(querySigner(query(2)));});});
  await test('state change during query callback invalidates snapshot',async()=>{const file=fx.paths(0).witness,original=fs.readFileSync(file);try{await assert.rejects(withSignerQueries([query()],()=>{fs.writeFileSync(file,Buffer.concat([original,Buffer.from(' ')]));return 'not a valid snapshot';}));}finally{fs.writeFileSync(file,original);}});
  await test('offline scan authenticates coordinator records and queries both slots',async()=>{const r=await scan();assert.equal(r.status,'ok');assert.equal(r.coordinatorComplete,true);assert.equal(r.recordsScanned,1);assert.equal(r.signers.length,2);assert.equal(r.cancellation,false);assert.equal(r.matches[0].digest,fx.op.digest);const out=JSON.stringify(r);assert(!out.includes(fx.password)&&!out.includes('synthetic-secret')&&!out.includes('ciphertext'));});
  await test('snapshot fingerprint is stable across inspections but inspection lease is not',async()=>{const a=await scan(),b=await scan();assert.equal(a.snapshotFingerprint,b.snapshotFingerprint);assert.notEqual(a.serviceInstance,b.serviceInstance);});
  await test('query epoch/nonce is bound into evidence fingerprint',async()=>{const a=await scan(),b=await scan({nonce:'8'});assert.equal(b.status,'ok');assert.notEqual(a.snapshotFingerprint,b.snapshotFingerprint);});
  await test('signer-only revision is bound into aggregate evidence fingerprint',async()=>{const a=await scan(),sf=fx.paths(0).state,wf=fx.paths(0).witness,saved=fs.readFileSync(sf),witness=fs.readFileSync(wf);fx.states[0].revision++;try{saveSigner(0);const b=await scan();assert.equal(b.status,'ok');assert.notEqual(a.snapshotFingerprint,b.snapshotFingerprint);}finally{fx.states[0].revision--;fs.writeFileSync(sf,saved);fs.writeFileSync(wf,witness);}});
  await test('wrong coordinator password returns incomplete evidence',async()=>{const r=await scan({password:'incorrect-password-for-fixture'});assert.equal(r.status,'unavailable');assert.equal(r.coordinatorComplete,false);});
  await test('scan budget cannot silently omit records',async()=>{assert.equal((await scan({maxRecords:0})).status,'unavailable');});
  const model=r=>({observation:{status:'ok',head:{number:'10',timestamp:'1000',hash:h(310)},state:{epoch:'0',nonce:'7',configuration:E.config(fx.binding.enrollment.profile,fx.binding.keys),relayNonce:'4',pending:false,entered:false},ancestry:r.signers.map(s=>({slot:s.slot,status:'compatible'})),inclusion:{status:'orphaned_local'}},operation:{method:'transfer',epoch:'0',nonce:'7',configuration:E.config(fx.binding.enrollment.profile,fx.binding.keys),relayNonce:'4',digest:fx.op.digest,signingSlots:[0,2],validAfter:'999',validUntil:'1100'},intents:r,now:'1000',pendingRelay:'unknown',relayCoverageUnavailable:false,lowerRelayUnresolved:false});
  await test('authentic local evidence feeds pure model but pending unknown still blocks',async()=>{const r=await scan();assert.equal(decide(model(r)).reason,'relay_conflict');});
  fx.states[0].intents['revoke:0:7']={digest:h(777)};saveSigner(0);
  await test('signer-only cancellation survives missing coordinator response',async()=>{const r=await scan();assert.equal(r.status,'ok');assert.equal(r.cancellation,false);assert.equal(r.signers[0].revocation,true);const m=model(r);m.pendingRelay='clear_local';assert.equal(decide(m).action,'review_revocation');});
  delete fx.states[0].intents['revoke:0:7'];saveSigner(0);
  const rev={id:'2',kind:'revoke',state:'prepared',request:{epoch:'0',nonce:'7',validAfter:'999',validUntil:'1100'},signatures:[]};saveOp(rev);index(2);
  await test('prepared-only coordinator revoke is sticky cancellation',async()=>{const r=await scan();assert(r.cancellation);assert(r.signers.every(s=>!s.revocation));const m=model(r);m.pendingRelay='clear_local';assert.equal(decide(m).reason,'cancellation_intent');});
  index(1);
  await test('authenticated contiguous orphan record is scanned without rewriting index',async()=>{const r=await scan();assert.equal(r.status,'ok');assert.equal(r.indexLag,1);assert(r.cancellation);});
  index(3);
  await test('missing indexed record fails closed',async()=>{assert.equal((await scan()).status,'unavailable');});index(2);
  fs.renameSync(path.join(fx.dir,'operations/2.json'),path.join(fx.dir,'operations/3.json'));
  await test('record sequence gap fails closed',async()=>{assert.equal((await scan()).status,'unavailable');});fs.renameSync(path.join(fx.dir,'operations/3.json'),path.join(fx.dir,'operations/2.json'));
  const sf=fx.paths(0).state,wf=fx.paths(0).witness,oldw=fs.readFileSync(wf);write(wf,{schema:'Phil.PQ16.Witness.v1',ciphertextHash:h(1)});
  await test('mismatched witness blocks query and scan',async()=>{await assert.rejects(querySigner(query()));assert.equal((await scan()).status,'unavailable');});fs.writeFileSync(wf,oldw);
  const beforestate=fx.states[0];fx.states[0]={...beforestate,floor:{epoch:'0',nonce:'8'},intents:{}};saveSigner(0);
  await test('coordinator index does not substitute for pruned signer history',async()=>{const r=await scan();assert.equal(r.status,'ok');assert.equal(r.signers[0].retained,false);assert.equal(decide(model(r)).reason,'intent_evidence_incomplete');});fx.states[0]=beforestate;saveSigner(0);
  const service=L.acquire(path.join(fx.dir,'service.lock'),'fixture-live-service');
  await test('active service is refused and retained',async()=>{assert.equal((await scan()).status,'unavailable');});L.release(service);
  write(path.join(fx.dir,'service.lock'),{pid:999999});
  await test('legacy service lock is refused without clearance',async()=>{assert.equal((await scan()).status,'unavailable');});fs.unlinkSync(path.join(fx.dir,'service.lock'));
  const sl=L.acquire(sf+'.lock','fixture-held-signer');
  await test('held signer lock is refused without clearance',async()=>{await assert.rejects(querySigner(query()));assert.equal((await scan()).status,'unavailable');});L.release(sl);
  write(path.join(fx.dir,'operations/2.json.tmp-unused'),{});
  await test('staging evidence is not silently ignored',async()=>{assert.equal((await scan()).status,'unavailable');});fs.unlinkSync(path.join(fx.dir,'operations/2.json.tmp-unused'));
  const savedop=fs.readFileSync(path.join(fx.dir,'operations/1.json'));saveOp({...fx.op,digest:h(222)});
  await test('authenticated but inconsistent request digest is refused',async()=>{assert.equal((await scan()).status,'unavailable');});fs.writeFileSync(path.join(fx.dir,'operations/1.json'),savedop);
  fs.renameSync(wf,wf+'.saved');fs.symlinkSync(wf+'.saved',wf);
  await test('symlinked witness is refused',async()=>{await assert.rejects(querySigner(query()));assert.equal((await scan()).status,'unavailable');});fs.unlinkSync(wf);fs.renameSync(wf+'.saved',wf);
  fs.chmodSync(sf,0o644);
  await test('non-private signer file is refused',async()=>{await assert.rejects(querySigner(query()));});fs.chmodSync(sf,0o600);
  // A real outer relay signature on wholly synthetic calldata. No SLH signing/broadcast.
  const data=new E.e.Interface(fx.binding.trusted.abi).encodeFunctionData('transfer',[fx.op.request,[0,2],['0x11','0x22']]);
  const raw=await fx.relay.signTransaction({type:0,chainId:31337,nonce:4,gasLimit:16777216,gasPrice:1,to:fx.binding.enrollment.account,data});
  const journal={schema:'Phil.PQ11.SubmissionJournal.v1',binding:fx.binding.trusted,raw,hash:E.e.keccak256(raw),data,method:'transfer',request:fx.op.request,digest:fx.op.digest,state:'submission_unknown',observed:false,receipt:null};
  write(path.join(fx.dir,'journal/1.json'),journal);
  await test('orphan submission journal matches encrypted intent without adopting or broadcasting',async()=>{const r=await scan();assert.equal(r.status,'ok');assert.equal(r.attempts[0].relayNonce,'4');assert.equal(r.attempts[0].hash,journal.hash);assert(!JSON.stringify(r).includes(raw));});
  saveOp({...fx.op,hash:journal.hash,state:'submitted'});fs.renameSync(path.join(fx.dir,'journal/1.json'),path.join(root,'saved-journal'));
  await test('saved submission missing its journal fails closed',async()=>{assert.equal((await scan()).status,'unavailable');});fs.renameSync(path.join(root,'saved-journal'),path.join(fx.dir,'journal/1.json'));
  write(path.join(fx.dir,'journal/1.json'),{...journal,digest:h(888)});
  await test('journal disagreement fails closed',async()=>{assert.equal((await scan()).status,'unavailable');});write(path.join(fx.dir,'journal/1.json'),journal);
  write(path.join(fx.dir,'journal/3.json'),journal);
  await test('unmatched journal fails closed',async()=>{assert.equal((await scan()).status,'unavailable');});fs.unlinkSync(path.join(fx.dir,'journal/3.json'));
  await test('queries never create or open a key vault',async()=>{assert(!fs.existsSync(path.join(fx.dir,'keys.json')));assert.equal((await scan()).status,'ok');});
  fs.mkdirSync(path.join(__dirname,'results'),{recursive:true});fs.writeFileSync(path.join(__dirname,'results/evidence-tests.json'),JSON.stringify({passed:checks.length,checks,platform:process.platform,node:process.version,scope:'Disposable encrypted synthetic signer/coordinator records and one test-only relay-signed journal; no SLH signing, no RPC, no broadcasting. Every check preserves all fixture file bytes and lock files.'},null,2)+'\n');console.log('Passed '+checks.length+' evidence checks.');
}finally{fs.rmSync(root,{recursive:true,force:true});}
})().catch(err=>{console.error(err);process.exitCode=1;});
