'use strict';
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {decide,Stopped}=require('./decision.cjs');
async function run(){
  const channel=new EventEmitter();
  channel.connected=true;
  let prompt;
  channel.send=(data,callback)=>{prompt=data;callback(null)};
  const digest='0x'+'a'.repeat(64);
  const check=(action,ms)=>decide(channel,action,digest,'fixture',ms);
  const refuse=(pending,reason='cancelled')=>assert.rejects(pending,e=>e instanceof Stopped && e.message===reason);
  const first=check('SIGN-0');
  const original=prompt.command;
  channel.emit('message',original);
  await first;
  for(const wrong of [original,'','SUBMIT '+digest,{},null]){
    const pending=check('SIGN-2');
    channel.emit('message',wrong);
    await refuse(pending);
  }
  const submit=check('SUBMIT');
  channel.emit('message',prompt.command.replace(digest,'0x'+'b'.repeat(64)));
  await refuse(submit);
  const dropped=check('SIGN-0');
  channel.emit('disconnect');
  await refuse(dropped);
  await refuse(check('SUBMIT',5),'expired');
  assert.equal(channel.listenerCount('message'),0);
  assert.equal(channel.listenerCount('disconnect'),0);
  channel.connected=false;
  await refuse(check('SIGN-0'));
  console.log('Exact answer accepted, stale, malformed, changed digest, timeout and disconnect refused.');
}
run().catch(err=>{console.error(err);process.exitCode=1});
