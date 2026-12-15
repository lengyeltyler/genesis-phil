'use strict';
// Disposable harness. The witness is the sole parent of each short-lived writer.
// Only a private inherited pipe carries signed checkpoints. No network listener.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {checkpoint:validate,startup,digest}=require('./relay-bootstrap.cjs');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {openLedger,operationDigest}=require('./relay-ledger.cjs');
const e=require('../pq-01/node_modules/ethers');
const encode=x=>Buffer.from(JSON.stringify(x)+'\n');
function receive(){
  const b=Buffer.alloc(32768);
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
  const {parent,record,mode,checkpoint}=receive();
  const pin=JSON.parse(process.env.PHIL_TEST_PIN);
  const verify=signed=>validate(record,pin,signed);
  try {verify(checkpoint);} catch {return 'bootstrap_refused';}
  if(digest(checkpoint)!==process.env.PHIL_TEST_HIGH_WATER)return 'witness_rollback_suspected';
  let pinned=verify(checkpoint);
  const anchor=pinned.anchor;
  const witness={
    check(h,tip,count,previous){
      assert.deepEqual(h,anchor);
      if(tip===pinned.tip && count===pinned.count)return;
      if(count===pinned.count+1 && previous===pinned.tip)throw Error('ledger_ahead_unwitnessed');
      throw Error('ledger_rolled_back_or_forked');
    },
    advance(previous,next){
      if(mode==='gap') process.kill(process.pid,'SIGKILL');
      fs.writeSync(1,encode({previous,next,count:pinned.count}));
      const updated=verify(receive());
      assert.deepEqual(updated,{bootstrap:pin.id,anchor,count:pinned.count+1,tip:next,previous});
      pinned=updated;
    }
  };
  let book;
  try {book=openLedger(parent,anchor,false,witness);}
  catch(err){
    if(['ledger_ahead_unwitnessed','ledger_rolled_back_or_forked'].includes(err.message))return err.message;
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
async function experiment(parent,anchor,tip,check,session,store){
  assert.equal(path.dirname(parent),fs.realpathSync(os.tmpdir()));
  assert(/^phil-relay-[A-Za-z0-9]{6}$/.test(path.basename(parent)) && fs.realpathSync(parent)===parent);
  assert(/^0x[0-9a-f]{40}$/.test(anchor.relay));
  const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'phil-witness-'));
  const dir=path.join(parent,anchor.relay);
  const {record,pin,read,advance}=session;
  assert.equal(startup(record,pin).tip,tip);
  let quarantine=0;
  async function run(mode,candidate=record,replay=null){
    const checkpoint=read();
    const child=spawn(process.execPath,[__filename,'writer'],{stdio:['pipe','pipe','ignore'],timeout:15000,
      env:{...process.env,PHIL_TEST_PIN:JSON.stringify(pin),PHIL_TEST_HIGH_WATER:digest(checkpoint)}});
    const done=new Promise((resolve,reject)=>{
      child.on('error',reject);
      child.on('close',(status,signal)=>resolve({status,signal}));
    });
    child.stdin.write(encode({parent,record:candidate,mode,checkpoint:replay??checkpoint}));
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
    for(const field of ['key','layoutHash','enrollment','deployment','authority']){
      const fake=structuredClone(record);
      if(field==='enrollment')fake.state.anchor.enrollment='0'.repeat(64);
      else if(field==='deployment')fake.state.account.receipt.status='0x0';
      else if(field==='authority')fake.signature='0'.repeat(128);
      else fake.state[field]='substitute';
      check('startup refuses altered '+field,session.probe(fake)==='bootstrap_refused' &&
        await run('read',fake)==='bootstrap_refused');
    }
    const original=read();
    assert.deepEqual(session.kill(),original);
    check('killed witness recovers signed count zero',await run('read')==='inspected');
    const oldStore=path.join(root,'old');
    fs.cpSync(store,oldStore,{recursive:true});
    const backup=path.join(parent,'start');
    fs.cpSync(dir,backup,{recursive:true});
    assert.equal(await run('hold'),'killed');
    retire();
    check('fresh writer reads signed tip after SIGKILL',await run('read')==='inspected');
    assert.equal(await run('gap'),'killed');
    retire();
    check('commit before witness advance blocks on restart',read().state.count===0 && fs.existsSync(path.join(dir,'001')) &&
      await run('read')==='ledger_ahead_unwitnessed');
    retire();
    // Reset only the isolated input fixture to the original witnessed bytes.
    fs.renameSync(dir,path.join(root,'retained-tree-'+quarantine));
    fs.cpSync(backup,dir,{recursive:true});
    assert.equal(await run('commit'),'killed');
    retire();
    check('witnessed reservation remains blocked after writer death',read().state.count===1 && await run('read')==='signature_incomplete');
    assert.throws(()=>advance(0,tip,tip));
    assert.throws(()=>advance(1,tip,tip));
    check('stale counter and stale predecessor refused',read().state.count===1);
    const current=read();
    assert.deepEqual(session.kill(),current);
    check('witness reboot preserves signed count one',await run('read')==='signature_incomplete');
    check('writer rejects old authentic receipt before opening',await run('read',record,original)==='witness_rollback_suspected');
    const latest=path.join(store,'checkpoint-1');
    const retained=path.join(root,'retained-checkpoint');
    fs.renameSync(latest,retained);
    assert.throws(read,/witness_rollback_suspected/);
    check('missing newest checkpoint blocks',true);
    fs.copyFileSync(path.join(store,'checkpoint-0'),latest);
    assert.throws(read,/witness_rollback_suspected/);
    check('replaced newest checkpoint blocks',true);
    fs.renameSync(retained,latest);
    fs.cpSync(dir,path.join(root,'preserved-ledger'),{recursive:true});
    fs.unlinkSync(path.join(dir,'001'));
    fs.truncateSync(path.join(dir,'commits'),32);
    check('coordinated truncation rejected across processes',await run('read')==='ledger_rolled_back_or_forked');
    retire();
    fs.renameSync(dir,path.join(root,'retained-tree-'+quarantine));
    fs.cpSync(backup,dir,{recursive:true});
    check('whole tree restore rejected across processes',await run('read')==='ledger_rolled_back_or_forked');
    retire();
    const live=path.join(root,'live');
    fs.renameSync(store,live);
    check('missing witness directory blocks',session.probe(record)==='witness_lost');
    fs.cpSync(oldStore,store,{recursive:true});
    assert.throws(read,/witness_rollback_suspected/);
    check('joint restore blocked by supervisor receipt',true);
    fs.renameSync(store,path.join(root,'replayed'));
    fs.renameSync(live,store);
    const key=path.join(store,'lab-key'),removed=path.join(root,'lost');
    fs.renameSync(key,removed);
    assert.throws(read,/witness_lost/);
    fs.renameSync(removed,key);
    assert.throws(read,/witness_lost/);
    check('key loss latches even if file reappears',true);
  } finally {fs.rmSync(root,{recursive:true,force:true});}
}
if(require.main===module){
  try {
    assert.equal(process.argv[2],'writer');
    fs.writeSync(1,encode({reason:writer(),action:'blocked',executable:false}));
  } catch {process.exitCode=1;}
}
module.exports={experiment};
