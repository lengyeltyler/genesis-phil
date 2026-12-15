'use strict';
// Disposable EDR experiment. One exclusive writer in a private lab per relay.
// No provider, network, key, wallet or broadcast API.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const assert=require('node:assert/strict');
const e=require('../pq-01/node_modules/ethers');
const {freeze,word,address,uint}=require('./proofs.cjs');
const {isCollectedFor}=require('./observe.cjs');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const bytes=row=>Buffer.from(JSON.stringify(row)+'\n');
const MAX=64, LIMIT=4096;
const anchors=new WeakSet(), readers=new WeakSet();
const isReader=fn=>readers.has(fn);
const {O_NOFOLLOW,O_NONBLOCK,O_RDONLY,O_DIRECTORY}=fs.constants;
const stat=file=>fs.lstatSync(file,{bigint:true});
const held=fd=>fs.fstatSync(fd,{bigint:true});
const same=(a,b)=>a.dev===b.dev && a.ino===b.ino && a.birthtimeNs===b.birthtimeNs;
function requirePrivate(s) {
  assert(s.uid===BigInt(process.getuid()) && !(s.mode & 0o7077n));
}
function anchorFor(observation,scope) {
  assert(isCollectedFor(observation,scope) && observation.status==='ok');
  const {trusted}=scope;
  assert.equal(trusted.chainId,'31337');
  const anchor=freeze({schema:'Phil.PQ18.DisposableRelay.v1',chain:trusted.chainId,
    genesis:word(trusted.genesisHash),relay:address(trusted.relay),
    account:address(trusted.enrollment.account),floor:observation.state.relayNonce,
    height:observation.head.number,block:observation.head.hash,root:observation.head.stateRoot,
    enrollment:require('./observe.cjs').provedEnrollment(observation)});
  anchors.add(anchor);
  return anchor;
}
// Narrow lab wire format. The entire calldata is the operation commitment.
function operationDigest(operation) {
  assert(typeof operation==='string' && /^[a-z][a-z0-9-]{0,31}$/.test(operation));
  return e.id('Phil.PQ18.RelayLab.v1/'+operation);
}
function decode(raw,operation,anchor) {
  assert(typeof raw==='string' && /^0x[0-9a-f]{2,2048}$/.test(raw));
  const tx=e.Transaction.from(raw);
  assert(tx.isSigned() && tx.serialized===raw && tx.type===2 && tx.chainId===31337n);
  assert(address(tx.from)===anchor.relay && address(tx.to)===anchor.account);
  assert(tx.value===0n && tx.accessList.length===0 && tx.data===operationDigest(operation));
  assert(tx.maxFeePerGas>=tx.maxPriorityFeePerGas && tx.gasLimit===60000n);
  return {raw,hash:e.keccak256(raw),nonce:String(tx.nonce),operation,digest:tx.data,
    maxFee:String(tx.maxFeePerGas),tip:String(tx.maxPriorityFeePerGas)};
}
function event(input,attempts,anchor) {
  if(input.kind==='reservation') {
    const tx=e.Transaction.from(input.unsigned);
    assert(!tx.isSigned() && tx.unsignedSerialized===input.unsigned && tx.chainId===31337n && tx.type===2);
    assert(tx.data===operationDigest(input.operation) && address(tx.to)===anchor.account && tx.value===0n);
    assert(tx.gasLimit===60000n && tx.accessList.length===0 && tx.maxFeePerGas>=tx.maxPriorityFeePerGas);
    assert.equal(BigInt(tx.nonce),BigInt(anchor.floor)+BigInt(new Set(attempts.map(x=>x.nonce)).size));
    assert(!attempts.some(x=>x.operation===input.operation));
    return {kind:'reservation',operation:input.operation,unsigned:tx.unsignedSerialized};
  }
  if(input.kind==='attempt') {
    const signed=decode(input.raw,input.operation,anchor);
    const previous=attempts.filter(x=>x.nonce===signed.nonce).at(-1);
    assert(!attempts.some(x=>x.hash===signed.hash || (x.operation===input.operation && x.nonce!==signed.nonce)));
    if(previous) {
      assert(previous.operation===input.operation && input.replaces===previous.hash);
      assert(BigInt(signed.maxFee)>BigInt(previous.maxFee) && BigInt(signed.tip)>BigInt(previous.tip));
    } else {
      assert.equal(input.replaces,null);
      assert.equal(BigInt(signed.nonce),BigInt(anchor.floor)+BigInt(new Set(attempts.map(x=>x.nonce)).size));
    }
    assert(uint(input.height,64)>=BigInt(anchor.height));
    const row={kind:'attempt',...signed,replaces:input.replaces,height:input.height,
      block:word(input.block),outcome:'unknown'};
    attempts.push(row);
    return row;
  }
  assert(input.kind==='receipt' && attempts.some(x=>x.hash===input.hash));
  assert(uint(input.height,64)>BigInt(anchor.height) && ['0','1'].includes(input.status));
  return {kind:'receipt',hash:word(input.hash),height:input.height,block:word(input.block),status:input.status};
}
function readRecord(file) {
  const fd=fs.openSync(file,O_RDONLY|O_NOFOLLOW|O_NONBLOCK);
  try {
    const s=held(fd);
    requirePrivate(s);
    assert(s.isFile() && s.nlink===1n && s.size>0n && s.size<=BigInt(LIMIT));
    const buf=Buffer.alloc(Number(s.size)+1);
    assert.equal(fs.readSync(fd,buf,0,buf.length,0),Number(s.size));
    assert(same(s,stat(file)) && held(fd).ctimeNs===s.ctimeNs);
    return buf.subarray(0,-1);
  } finally { fs.closeSync(fd); }
}
function openLedger(parent,anchor,create=false,witness=null) {
  assert(witness && typeof witness.check==='function' && typeof witness.advance==='function','missing witness');
  assert.equal(fs.realpathSync(parent),parent);
  assert.equal(path.dirname(parent),fs.realpathSync(require('node:os').tmpdir()));
  assert(/^phil-relay-[A-Za-z0-9]{6}$/.test(path.basename(parent)));
  if(create) assert(anchors.has(anchor));
  anchor=freeze(structuredClone(anchor));
  requirePrivate(stat(parent));
  const dir=path.join(parent,address(anchor.relay)), lock=path.join(dir,'writer');
  if(create) fs.mkdirSync(dir,{mode:0o700});
  const directory=fs.openSync(dir,O_DIRECTORY|O_RDONLY|O_NOFOLLOW);
  let fd, closed=false, failed=false;
  const nonce=crypto.randomBytes(16);
  function verify() {
    assert(!closed && !failed && same(stat(dir),held(directory)));
    const s=held(fd);
    requirePrivate(s);
    assert(same(s,stat(lock)) && s.nlink===1n && s.size===16n && readRecord(lock).equals(nonce));
  }
  function persist(file,b) {
    assert(b.length<=LIMIT);
    const out=fs.openSync(file,'wx',0o600);
    try { fs.writeFileSync(out,b); fs.fsyncSync(out); }
    finally { fs.closeSync(out); }
    fs.fsyncSync(directory);
  }
  function snapshot() {
    verify();
    const names=fs.readdirSync(dir).filter(n=>n!=='writer').sort();
    assert(names.length>=2 && names.length<=MAX+2 && names.pop()==='commits');
    const commits=readRecord(path.join(dir,'commits'));
    assert.equal(commits.length,32*names.length);
    const attempts=[],events=[];
    let tip=null;
    for(const [i,name] of names.entries()) {
      assert.equal(name,String(i).padStart(3,'0'));
      const b=readRecord(path.join(dir,name)), parsed=JSON.parse(b);
      const data=i===0?anchor:event(parsed.data,attempts,anchor);
      if(events.at(-1)?.kind==='reservation') {
        assert(data.kind==='attempt' && data.operation===events.at(-1).operation);
        assert.equal(e.Transaction.from(data.raw).unsignedSerialized,events.at(-1).unsigned);
      }
      assert(b.equals(bytes({seq:i,previous:tip,data})));
      tip=sha(b);
      assert.equal(commits.subarray(i*32,i*32+32).toString('hex'),tip);
      if(i) events.push(data);
    }
    verify();
    witness.check(anchor,tip,events.length,events.length?commits.subarray(-64,-32).toString('hex'):null);
    return freeze({anchor,events,attempts,tip});
  }
  function commit(b) {
    const file=path.join(dir,'commits');
    const marker=fs.openSync(file,fs.constants.O_WRONLY|fs.constants.O_APPEND|O_NOFOLLOW|O_NONBLOCK);
    try {
      const s=held(marker);
      requirePrivate(s);
      assert(s.isFile() && s.nlink===1n && same(s,stat(file)));
      fs.writeFileSync(marker,Buffer.from(sha(b),'hex'));
      fs.fsyncSync(marker);
    } finally { fs.closeSync(marker); }
  }
  function append(input) {
    const base=snapshot();
    assert(base.events.length<MAX);
    const data=event(input,[...base.attempts],anchor);
    const seq=base.events.length+1;
    const b=bytes({seq,previous:base.tip,data});
    verify();
    try {
      persist(path.join(dir,String(seq).padStart(3,'0')),b);
      commit(b);
      witness.advance(base.tip,sha(b));
      assert.equal(snapshot().tip,sha(b));
      return data.hash;
    } catch(error) { failed=true; throw error; }
  }
  function close() {
    try {
      verify();
      fs.unlinkSync(lock);
      fs.fsyncSync(directory);
    } finally {
      if(!closed) { closed=true; try { fs.closeSync(fd); } finally { fs.closeSync(directory); } }
    }
  }
  try {
    requirePrivate(held(directory));
    fd=fs.openSync(lock,'wx+',0o600);
    fs.writeFileSync(fd,nonce); fs.fsyncSync(fd); fs.fsyncSync(directory);
    if(create) {
      const parentFd=fs.openSync(parent,O_DIRECTORY|O_RDONLY|O_NOFOLLOW);
      try { fs.fsyncSync(parentFd); } finally { fs.closeSync(parentFd); }
      const header=bytes({seq:0,previous:null,data:anchor});
      persist(path.join(dir,'000'),header);
      persist(path.join(dir,'commits'),Buffer.from(sha(header),'hex'));
      witness.advance(null,sha(header));
    }
    snapshot();
  } catch(error) {
    if(fd!==undefined) fs.closeSync(fd);
    fs.closeSync(directory);
    throw error;
  }
  function record(raw,operation,replaces,observation,scope) {
    const at=anchorFor(observation,scope);
    for(const k of ['genesis','relay','account']) assert.equal(at[k],anchor[k]);
    return append({kind:'attempt',raw,operation,replaces,height:at.height,block:at.block});
  }
  function receipt(review) {
    const event=require('./relay-reconcile.cjs').verifiedReceipt(review,snapshot);
    return append(event);
  }
  readers.add(snapshot);
  const reserve=(unsigned,operation)=>append({kind:'reservation',unsigned,operation});
  return Object.freeze({record,receipt,snapshot,close,reserve});
}
module.exports={anchorFor,operationDigest,openLedger,isReader};
