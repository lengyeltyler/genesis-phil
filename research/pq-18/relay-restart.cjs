'use strict';
// Disposable harness. The witness is the sole parent of each short-lived writer.
// Only a private inherited pipe carries signed checkpoints. No network listener.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const crypto=require('node:crypto'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {openLedger,operationDigest}=require('./relay-ledger.cjs');
const e=require('../pq-01/node_modules/ethers');
const encode=x=>Buffer.from(JSON.stringify(x)+'\n');
function receive(){
  const b=Buffer.alloc(8192);
  const deadline=Date.now()+10000;
  for(let n=0;n<b.length && Date.now()<deadline;){
    try { assert.equal(fs.readSync(0,b,n,1,null),1); }
    catch(err){
      if(err.code!=='EAGAIN') throw err;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,5);
      continue;
    }
    if(b[n++]===10)return JSON.parse(b.subarray(0,n));
  }
  throw Error('witness unavailable');
}
function writer(){
  const {parent,key,mode,checkpoint}=receive();
  const verify=({state,signature})=>{
    assert(crypto.verify(null,encode(state),key,Buffer.from(signature,'hex')));
    return state;
  };
  let pinned=verify(checkpoint);
  const anchor=pinned.anchor;
  const witness={
    check(h,tip){
      assert.deepEqual(h,anchor);
      if(tip!==pinned.tip) throw Error('witness mismatch');
    },
    advance(previous,next){
      if(mode==='gap') process.kill(process.pid,'SIGKILL');
      fs.writeSync(1,encode({previous,next,count:pinned.count}));
      const updated=verify(receive());
      assert.deepEqual(updated,{anchor,count:pinned.count+1,tip:next,previous});
      pinned=updated;
    }
  };
  let book;
  try {book=openLedger(parent,anchor,false,witness);}
  catch(err){
    if(err.message==='witness mismatch') return 'mismatch';
    throw err;
  }
  if(mode==='hold')process.kill(process.pid,'SIGKILL');
  if(mode==='commit'||mode==='gap'){
    const tx=e.Transaction.from({chainId:31337,type:2,nonce:Number(anchor.floor),to:anchor.account,
      gasLimit:60000n,maxFeePerGas:3000000000n,maxPriorityFeePerGas:1000000000n,
      value:0,data:operationDigest('restart')});
    book.reserve(tx.unsignedSerialized,'restart');
    assert.equal(book.snapshot().events.at(-1).kind,'reservation');
    process.kill(process.pid,'SIGKILL');
  }
  const pending=book.snapshot().events.at(-1)?.kind==='reservation';
  book.close();
  return pending?'signature_incomplete':'inspected';
}
async function experiment(parent,anchor,tip,check){
  assert.equal(path.dirname(parent),fs.realpathSync(os.tmpdir()));
  assert(/^phil-relay-[A-Za-z0-9]{6}$/.test(path.basename(parent)) && fs.realpathSync(parent)===parent);
  assert(/^0x[0-9a-f]{40}$/.test(anchor.relay));
  const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'phil-witness-'));
  const dir=path.join(parent,anchor.relay);
  const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
  const key=publicKey.export({format:'pem',type:'spki'});
  let count=-1,quarantine=0;
  const file=i=>path.join(root,'checkpoint-'+i);
  function read(){
    const record=JSON.parse(fs.readFileSync(file(count)));
    assert(crypto.verify(null,encode(record.state),publicKey,Buffer.from(record.signature,'hex')));
    assert.deepEqual(record.state.anchor,anchor);
    assert.equal(record.state.count,count);
    return record;
  }
  function advance(expected,previous,next){
    assert.equal(expected,count);
    assert.equal(previous,count<0?null:read().state.tip);
    assert(/^[0-9a-f]{64}$/.test(next) && next!==previous);
    const state={anchor,count:count+1,tip:next,previous};
    const signature=crypto.sign(null,encode(state),privateKey).toString('hex');
    const fd=fs.openSync(file(state.count),'wx',0o600);
    try {fs.writeFileSync(fd,encode({state,signature}));fs.fsyncSync(fd);} finally {fs.closeSync(fd);}
    const d=fs.openSync(root,'r');
    try {fs.fsyncSync(d);} finally {fs.closeSync(d);}
    count++;
    return read();
  }
  async function run(mode){
    const checkpoint=read();
    const child=spawn(process.execPath,[__filename,'writer'],{stdio:['pipe','pipe','ignore'],timeout:15000});
    const done=new Promise((resolve,reject)=>{
      child.on('error',reject);
      child.on('close',(status,signal)=>resolve({status,signal}));
    });
    child.stdin.write(encode({parent,key,mode,checkpoint}));
    let result;
    try {
      for await(const line of require('node:readline').createInterface({input:child.stdout})){
        const msg=JSON.parse(line);
        if(msg.next){
          assert.equal(mode,'commit');
          child.stdin.write(encode(advance(msg.count,msg.previous,msg.next)));
        } else result=msg;
      }
      const {status,signal}=await done;
      if(signal==='SIGKILL')return 'killed';
      assert.equal(status,0);
      assert(result && result.action==='blocked' && result.executable===false);
      return result.reason;
    } finally {if(child.exitCode===null && !child.signalCode)child.kill('SIGKILL');}
  }
  // Only after a known test child has exited. Retain each lock outside the tree.
  function retire(){
    fs.renameSync(path.join(dir,'writer'),path.join(root,'retained-'+quarantine++));
  }
  try {
    advance(-1,null,tip);
    const backup=path.join(parent,'start');
    fs.cpSync(dir,backup,{recursive:true});
    assert.equal(await run('hold'),'killed');
    retire();
    check('fresh writer reads signed tip after SIGKILL',await run('read')==='inspected');
    assert.equal(await run('gap'),'killed');
    retire();
    check('commit before witness advance blocks on restart',count===0 && fs.existsSync(path.join(dir,'001')) &&
      await run('read')==='mismatch');
    retire();
    // Reset only the isolated input fixture to the original witnessed bytes.
    fs.renameSync(dir,path.join(root,'retained-tree-'+quarantine));
    fs.cpSync(backup,dir,{recursive:true});
    assert.equal(await run('commit'),'killed');
    retire();
    check('witnessed reservation remains blocked after writer death',count===1 && await run('read')==='signature_incomplete');
    assert.throws(()=>advance(0,tip,tip));
    assert.throws(()=>advance(1,tip,tip));
    check('stale counter and stale predecessor refused',read().state.count===1);
    fs.unlinkSync(path.join(dir,'001'));
    fs.truncateSync(path.join(dir,'commits'),32);
    check('coordinated truncation rejected across processes',await run('read')==='mismatch');
    retire();
    fs.renameSync(dir,path.join(root,'retained-tree-'+quarantine));
    fs.cpSync(backup,dir,{recursive:true});
    check('whole tree restore rejected across processes',await run('read')==='mismatch');
    retire();
    fs.copyFileSync(file(0),file(1));
    assert.throws(read);
    check('older signed witness rejected by live counter',count===1);
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
if(require.main===module){
  try {
    assert.equal(process.argv[2],'writer');
    fs.writeSync(1,encode({reason:writer(),action:'blocked',executable:false}));
  } catch {process.exitCode=1;}
}
module.exports={experiment};
