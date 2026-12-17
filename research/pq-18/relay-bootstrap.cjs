'use strict';
// Disposable process roles only. The supervisor pins the authority and latest
// acknowledgement independently of the two directories under test.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const encode=x=>Buffer.from(JSON.stringify(x)+'\n');
const digest=x=>crypto.createHash('sha256').update(encode(x)).digest('hex');
const pem=k=>crypto.createPublicKey(k).export({format:'pem',type:'spki'});
const sign=(key,state)=>({state,signature:crypto.sign(null,encode(state),key).toString('hex')});
function verify(key,{state,signature}){
  assert(/^[0-9a-f]{128}$/.test(signature));
  assert(crypto.verify(null,encode(state),key,Buffer.from(signature,'hex')));
  return state;
}
function startup(record,pin){
  assert.equal(digest(record),pin.id);
  const s=verify(pin.authority,record);
  assert(s.domain==='Phil.PQ18.DisposableBootstrap.v1' && s.anchor.chain==='31337' && s.count===0);
  assert.equal(s.tip,digest({seq:0,previous:null,data:s.anchor}));
  assert.equal(s.layoutHash,digest(s.slots));
  assert.equal(s.account.address,s.anchor.account);
  for(const item of [s.account,s.token,s.verifier]){
    assert(item.receipt.contractAddress===item.address && item.receipt.status==='0x1');
    assert.equal(item.receipt.transactionHash,item.tx);
    assert(/^0x[0-9a-f]{64}$/.test(item.codeHash));
  }
  return s;
}
function checkpoint(record,pin,signed){
  const s=startup(record,pin),state=verify(s.key,signed);
  assert.equal(state.bootstrap,pin.id);
  assert.deepEqual(state.anchor,s.anchor);
  assert(Number.isSafeInteger(state.count) && state.count>=0 && state.count<=64);
  assert(/^[0-9a-f]{64}$/.test(state.tip));
  if(!state.count)assert(state.tip===s.tip && state.previous===null);
  return state;
}
function role({mode,dir,record,anchor,evidence,key,expected,change,authorization}){
  if(mode==='authority'){
    const sk=crypto.generateKeyPairSync('ed25519').privateKey;
    const state={domain:'Phil.PQ18.DisposableBootstrap.v1',...evidence,layoutHash:digest(evidence.slots),
      key,anchor,count:0,tip:digest({seq:0,previous:null,data:anchor})};
    const signed=sign(sk,state),pin={authority:pem(sk),id:digest(signed)};
    startup(signed,pin);
    return {record:signed,pin};
  }
  assert(path.dirname(dir)===fs.realpathSync(os.tmpdir()) && /^phil-witness-[A-Za-z0-9]{6}$/.test(path.basename(dir)));
  const file=n=>path.join(dir,n);
  function persist(name,data){
    const fd=fs.openSync(file(name),'wx',0o600);
    try {fs.writeFileSync(fd,data);fs.fsyncSync(fd);} finally {fs.closeSync(fd);}
    const d=fs.openSync(dir,'r');
    try {fs.fsyncSync(d);} finally {fs.closeSync(d);}
  }
  function read(name){
    const stat=fs.lstatSync(file(name));
    assert(stat.isFile() && stat.nlink===1 && stat.size<=16384 && !(stat.mode & 0o077));
    return fs.readFileSync(file(name));
  }
  if(mode==='create'){
    assert.equal(fs.realpathSync(dir),dir);
    assert.deepEqual(fs.readdirSync(dir),[]);
    const sk=crypto.generateKeyPairSync('ed25519').privateKey;
    persist('lab-key',sk.export({format:'pem',type:'pkcs8'}));
    return {key:pem(sk)};
  }
  const pin=JSON.parse(process.env.PHIL_TEST_PIN);
  let s,sk;
  try {s=startup(record,pin);} catch {return {reason:'bootstrap_refused'};}
  try {
    assert.equal(fs.realpathSync(dir),dir);
    sk=crypto.createPrivateKey(read('lab-key'));
    assert.equal(pem(sk),s.key);
  } catch {return {reason:'witness_lost'};}
  function commit(count,tip,previous){
    const c=sign(sk,{bootstrap:pin.id,anchor:s.anchor,count,tip,previous});
    persist('checkpoint-'+count,encode(c));
    return {signed:c};
  }
  if(mode==='initialize'){
    assert.deepEqual(fs.readdirSync(dir),['lab-key']);
    persist('binding',encode(pin.id));
    return commit(0,s.tip,null);
  }
  try {assert(read('binding').equals(encode(pin.id)));}
  catch {return {reason:'bootstrap_mismatch'};}
  let signed,state;
  try {
    assert(Number.isSafeInteger(expected.count) && expected.count>=0 && expected.count<=64);
    const extra=fs.readdirSync(dir).length-(expected.count+3);
    assert(extra===0 || (extra===1 && expected.count<64));
    for(let i=0;i<=expected.count;i++){
      const previous=state?.tip??null;
      const bytes=read('checkpoint-'+i);
      signed=JSON.parse(bytes);
      assert(bytes.equals(encode(signed)));
      state=checkpoint(record,pin,signed);
      assert(state.count===i && state.previous===previous);
    }
    assert.equal(digest(signed),expected.hash);
    if(extra){
      const b=read('checkpoint-'+(expected.count+1)),c=JSON.parse(b);
      const forward=checkpoint(record,pin,c);
      assert(b.equals(encode(c)) && forward.previous===state.tip && forward.count===state.count+1);
      return {reason:'uncertain_forward'};
    }
  } catch {return {reason:'witness_rollback_suspected'};}
  if(mode==='advance'){
    try {assert.deepEqual(verify(s.controller,authorization),advanceRequest(pin,expected,change));}
    catch {return {reason:'caller_refused'};}
    assert(change.count===state.count && change.previous===state.tip && state.count<64);
    assert(/^[0-9a-f]{64}$/.test(change.next) && change.next!==state.tip);
    return commit(state.count+1,change.next,state.tip);
  }
  assert(mode==='read' || mode==='kill');
  return {signed};
}
function call(input,pin){
  const child=spawnSync(process.execPath,[__filename],{input:encode(input),timeout:10000,
    env:{...process.env,PHIL_TEST_PIN:JSON.stringify(pin??null)}});
  if(input.mode==='kill')assert.equal(child.signal,'SIGKILL');
  else assert.equal(child.status,0,'role refused');
  return JSON.parse(child.stdout);
}
function advanceRequest(pin,expected,change){
  return {domain:'Phil.PQ18.WitnessAdvance.v1',bootstrap:pin.id,expected,change};
}
function enroll(dir,anchor,evidence,controllerKey){
  const local=controllerKey?null:crypto.generateKeyPairSync('ed25519').privateKey;
  evidence={...evidence,controller:controllerKey||pem(local)};
  const {key}=call({mode:'create',dir});
  const {record,pin}=call({mode:'authority',anchor,evidence,key});
  const s=startup(record,pin);
  assert.deepEqual(s.anchor,anchor);
  assert.equal(s.key,key);
  let expected,lost=false;
  function request(mode,change){
    if(lost)throw Error('witness_lost');
    const authorization=mode==='advance'?sign(local,advanceRequest(pin,expected,change)):undefined;
    const out=call({mode,record,dir,expected,change,authorization},pin);
    if(out.reason==='witness_lost')lost=true;
    if(out.reason)throw Error(out.reason);
    const state=checkpoint(record,pin,out.signed);
    if(mode==='initialize')assert.equal(state.count,0);
    else if(mode==='advance'){
      assert(state.count===expected.count+1 && state.previous===expected.tip && state.tip===change.next);
    } else assert.equal(digest(out.signed),expected.hash);
    expected={count:state.count,hash:digest(out.signed),tip:state.tip};
    return out.signed;
  }
  request('initialize');
  return {record,pin,read:()=>request('read'),kill:()=>request('kill'),
    advance:(count,previous,next)=>request('advance',{count,previous,next}),
    probe:(other,root=dir)=>call({mode:'read',record:other,dir:root,expected},pin).reason};
}
if(require.main===module){
  try {
    const input=JSON.parse(fs.readFileSync(0));
    fs.writeSync(1,encode(role(input)));
    if(input.mode==='kill')process.kill(process.pid,'SIGKILL');
  } catch {process.exitCode=1;}
}
module.exports={enroll,checkpoint,startup,digest,advanceRequest,role};
