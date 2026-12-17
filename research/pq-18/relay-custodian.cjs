'use strict';
// One disposable enrollment per trusted custodian. Only Node built-ins.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const assert=require('node:assert/strict');
const {digest,startup,checkpoint,advanceRequest,role}=require('./relay-bootstrap.cjs');
const bytes=x=>Buffer.from(JSON.stringify(x)+'\n');
const sign=(key,state)=>({state,signature:crypto.sign(null,bytes(state),key).toString('hex')});
function verify(key,entry){
  assert(/^[0-9a-f]{128}$/.test(entry.signature));
  assert(crypto.verify(null,bytes(entry.state),key,Buffer.from(entry.signature,'hex')));
  return entry.state;
}
function save(dir,name,data){
  const fd=fs.openSync(path.join(dir,name),'wx',0o600);
  try {fs.writeFileSync(fd,data);fs.fsyncSync(fd);} finally {fs.closeSync(fd);}
  const root=fs.openSync(dir,'r');
  try {fs.fsyncSync(root);} finally {fs.closeSync(root);}
}
function load(dir,name){
  const p=path.join(dir,name),s=fs.lstatSync(p);
  assert(s.isFile() && s.nlink===1 && s.size>0 && s.size<=32768 && !(s.mode&0o077));
  return fs.readFileSync(p);
}
function reservation(anchor,previous){
  // Fixed unsigned type-2 vector for the synthetic relay fixture.
  assert(anchor.floor==='0' && /^0x[0-9a-f]{40}$/.test(anchor.account));
  return {seq:1,previous,data:{kind:'reservation',operation:'restart',
    unsigned:'0x02f849827a6980843b9aca0084b2d05e0082ea6094'+anchor.account.slice(2)+'80a0904ed541ec2e70040b79882484e0f0aedbb24178da4261839db7d94b30174a2bc0'}};
}
function zero(anchor){return {seq:0,previous:null,data:anchor};}
function write(dir,entry){
  save(dir,String(entry.seq).padStart(3,'0'),bytes(entry));
  const fd=fs.openSync(path.join(dir,'commits'),entry.seq?'a':'wx',0o600);
  try {fs.writeFileSync(fd,Buffer.from(digest(entry),'hex'));fs.fsyncSync(fd);} finally {fs.closeSync(fd);}
  const root=fs.openSync(dir,'r');
  try {fs.fsyncSync(root);} finally {fs.closeSync(root);}
}
function ledger(start){
  const {dir,record,pin}=start,s=startup(record,pin);
  const names=fs.readdirSync(dir).sort(),first=zero(s.anchor);
  assert.deepEqual(names,names.length===2?['000','commits']:['000','001','commits']);
  const entries=names.length===2?[first]:[first,reservation(s.anchor,s.tip)];
  entries.forEach((x,i)=>assert(load(dir,'00'+i).equals(bytes(x))));
  assert(load(dir,'commits').equals(Buffer.from(entries.map(digest).join(''),'hex')));
  return digest(entries.at(-1));
}
function stateAt(dir,key){
  const names=fs.readdirSync(dir).sort();
  assert(names.length>=1 && names.length<=4);
  let start,ack,intent,lost=false,previous=null;
  for(const [seq,name] of names.entries()){
    assert.equal(name,'event-'+seq);
    const raw=load(dir,name),entry=JSON.parse(raw);
    assert(raw.equals(bytes(entry)));
    const state=verify(key,entry);
    assert(state.domain==='Phil.DisposableCustodian.v1' && state.seq===seq && state.previous===previous && !lost);
    previous=digest(entry);
    const {event,data}=state;
    if(seq===0){
      assert.equal(event,'enroll');
      start=data;
      const s=startup(start.record,start.pin);
      assert.equal(s.controller,key);
      assert.equal(checkpoint(start.record,start.pin,start.initial).count,0);
      ack=start.initial;
    } else if(event==='intent'){
      assert(!intent && ack.state.count===0);
      assert.equal(data,digest(reservation(ack.state.anchor,ack.state.tip)));
      intent=data;
    } else if(event==='ack'){
      const next=checkpoint(start.record,start.pin,data);
      assert(intent && next.count===1 && next.previous===ack.state.tip && next.tip===intent);
      ack=data;intent=null;
    } else {
      assert.equal(event,'witness_lost');
      lost=true;
    }
    assert(state.count===ack.state.count && state.receipt===digest(ack));
  }
  return {start,ack,intent,lost,head:previous,length:names.length};
}
function expected(ack){return {count:ack.state.count,hash:digest(ack),tip:ack.state.tip};}
function witness(start,ack,mode='read',change,authorization){
  const {record,pin,store}=start;
  const child=require('node:child_process').spawnSync(process.execPath,[require.resolve('./relay-bootstrap.cjs')],{
    input:bytes({mode,dir:store,record,expected:expected(ack),change,authorization}),timeout:10000,
    env:{...process.env,PHIL_TEST_PIN:JSON.stringify(pin)}});
  assert.equal(child.status,0);
  return JSON.parse(child.stdout);
}
function inspect(state){
  const {start,ack,intent,lost}=state;
  if(lost)return 'witness_lost';
  const w=witness(start,ack);
  if(w.reason==='witness_lost')return 'witness_lost';
  if(['bootstrap_mismatch','bootstrap_refused'].includes(w.reason))return 'bootstrap_mismatch';
  if(w.reason && w.reason!=='uncertain_forward')return 'rollback_suspected';
  const tip=ledger(start);
  if(tip!==ack.state.tip && tip!==intent)return 'rollback_suspected';
  if(intent || w.reason==='uncertain_forward')return 'uncertain_forward';
  return 'resume_blocked';
}
function create(dir){
  assert.deepEqual(fs.readdirSync(dir),[]);
  const pair=crypto.generateKeyPairSync('ed25519'),key=pair.publicKey.export({type:'spki',format:'pem'});
  let head=null;
  function read(){
    const state=stateAt(dir,key);
    assert.equal(state.head,head);
    return state;
  }
  function append(event,data,ack){
    const seq=head?read().length:0;
    const entry=sign(pair.privateKey,{domain:'Phil.DisposableCustodian.v1',seq,previous:head,event,data,
      count:ack.state.count,receipt:digest(ack)});
    save(dir,'event-'+seq,bytes(entry));
    head=digest(entry);
    return read();
  }
  function handle({op,data}){
    if(op==='key')return key;
    if(op==='enroll'){
      if(head)return 'prior_enrollment_exists';
      assert.equal(startup(data.record,data.pin).controller,key);
      assert.equal(checkpoint(data.record,data.pin,data.initial).count,0);
      return append('enroll',data,data.initial).head;
    }
    const {start,ack,intent,lost}=read();
    if(op==='attest'){
      if(!lost && witness(start,ack).reason==='witness_lost')append('witness_lost',null,ack);
      return sign(pair.privateKey,{domain:'Phil.CustodianHead.v1',nonce:data,head});
    }
    assert(!lost);
    if(op==='intent'){
      assert(!intent && ack.state.count===0 && ledger(start)===ack.state.tip);
      const next=digest(reservation(ack.state.anchor,ack.state.tip));
      append('intent',next,ack);
      const change={count:0,previous:ack.state.tip,next};
      return {change,authorization:sign(pair.privateKey,advanceRequest(start.pin,expected(ack),change))};
    }
    assert(op==='ack' && intent);
    const s=checkpoint(start.record,start.pin,data);
    assert(s.count===1 && s.previous===ack.state.tip && s.tip===intent && ledger(start)===s.tip);
    assert.deepEqual(witness(start,data).signed,data);
    return append('ack',data,data).head;
  }
  return handle;
}
function resume(dir,key,nonce,attestation){
  try {
    const state=stateAt(dir,key);
    assert.deepEqual(verify(key,attestation),{domain:'Phil.CustodianHead.v1',nonce,head:state.head});
    return inspect(state);
  } catch {return 'rollback_suspected';}
}
module.exports={create,resume,stateAt,write,zero,reservation,witness};
