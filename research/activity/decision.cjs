'use strict';
// Terminal IPC only. The child owns the deadline and matches the exact answer.
const {randomBytes}=require('node:crypto');
const {performance}=require('node:perf_hooks');
class Stopped extends Error {}
function decide(channel,action,digest,display,timeout=90000){
  if(!channel.connected)return Promise.reject(new Stopped('cancelled'));
  const token=randomBytes(8).toString('hex');
  const command=action+' '+digest+' '+token;
  const deadline=performance.now()+timeout;
  return new Promise((resolve,reject)=>{
    function finish(reason){
      clearTimeout(timer);
      channel.off('disconnect',cancel);
      channel.off('message',receive);
      if(reason)reject(new Stopped(reason));
      else resolve();
    }
    function cancel(){finish('cancelled')}
    function receive(answer){
      if(performance.now()>=deadline)return finish('expired');
      if(!channel.connected || answer!==command)return cancel();
      finish();
    }
    const timer=setTimeout(()=>finish('expired'),timeout);
    channel.once('disconnect',cancel);
    channel.once('message',receive);
    channel.send({prompt:true,action,display,command},err=>{if(err)cancel()});
  });
}
module.exports={decide,Stopped};
