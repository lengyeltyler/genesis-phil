'use strict';
// Synthetic, built-in-only crash lab. The parent routes IPC and cuts power to
// test processes with SIGKILL. It never supplies a recovered pin or receipt.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {fork}=require('node:child_process');
const C=require('./relay-custodian.cjs'),B=require('./relay-bootstrap.cjs');
const outcome=reason=>({reason,action:'blocked',executable:false});
if(require.main===module && process.send){
  let service,receipt,nonce,config;
  const role=process.argv[2];
  process.on('message',({op,data})=>{
    try {
      let result;
      if(op==='init'){
        config=data;
        if(role==='custodian')service=C.create(config.dir);
        result=true;
      } else if(role==='custodian')result=service({op,data});
      else if(role==='supervisor'){
        if(op==='challenge')result=nonce=crypto.randomBytes(32).toString('hex');
        else if(op==='resume'){
          assert(nonce);
          result=outcome(C.resume(config.dir,config.key,nonce,data));
          nonce=null;
        } else {
          const state=C.stateAt(config.dir,config.key);
          if(op==='receive'){
            const next=B.checkpoint(state.start.record,state.start.pin,data);
            assert(next.previous===state.ack.state.tip && next.tip===state.intent);
            receipt=data;
            result='received_unconfirmed';
          } else {
            assert(op==='confirm' && state.head===data && receipt);
            assert.deepEqual(state.ack,receipt);
            result=outcome('resume_blocked');
          }
        }
      } else {
        const {start,ack,intent}=C.stateAt(config.dir,config.key);
        if(role==='writer'){
          const entry=op==='zero'?C.zero(ack.state.anchor):C.reservation(ack.state.anchor,ack.state.tip);
          assert.equal(B.digest(entry),op==='zero'?ack.state.tip:intent);
          C.write(start.dir,entry);result='written';
        } else {
          assert.equal(role,'witness');
          if(op==='reply')result=receipt;
          else {
            process.env.PHIL_TEST_PIN=JSON.stringify(start.pin);
            const expected={count:ack.state.count,hash:B.digest(ack),tip:ack.state.tip};
            const r=B.role({mode:'advance',record:start.record,dir:start.store,expected,...data});
            if(r.reason)result=r.reason;
            else {receipt=r.signed;result='persisted';}
          }
        }
      }
      process.send({result});
    } catch {process.send({error:true});}
  });
} else if(require.main===module) main().catch(err=>{console.error('Custodian test failure',err.stack?.split('\n').filter(l=>l.includes(' at ')).slice(0,4));process.exitCode=1;});
module.exports={main};
async function main(real){
  const checks=[];
  function check(name,ok){assert(ok,name);checks.push(name);console.log('PASS',name);}
  const tmp=fs.realpathSync(os.tmpdir()),h=x=>'0x'+x.repeat(64),a=x=>'0x'+x.repeat(40);
  const anchor=real?.anchor??{chain:'31337',genesis:h('1'),account:a('a'),relay:a('b'),block:h('2'),height:'1',floor:'0',root:h('3'),enrollment:'4'.repeat(64)};
  const dep=(addr,c)=>({address:addr,codeHash:h(c),tx:h(c),receipt:{contractAddress:addr,status:'0x1',transactionHash:h(c)}});
  const evidence=real?.evidence??{slots:{key0:'0',key1:'1',key2:'2'},account:dep(a('a'),'5'),verifier:dep(a('c'),'6'),token:dep(a('d'),'7')};
  for(const boundary of real?['recorded']:['zero','intent','ledger','persisted','received','recorded']){
    const children=new Set(),roots=[];
    function fresh(prefix){const p=fs.mkdtempSync(path.join(tmp,'phil-'+prefix+'-'));roots.push(p);return p;}
    const dir=fresh('custody'),ledger=fresh('history'),store=fresh('witness');
    async function start(name,key){
      const child=fork(__filename,[name],{stdio:['ignore','ignore','ignore','ipc']});
      const actor={child,done:new Promise(resolve=>child.once('exit',(code,signal)=>resolve(signal))),
        ask(op,data){return new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error('IPC deadline')),15000);
          child.once('message',m=>{clearTimeout(timer);m.error?reject(Error(name+' '+op)):resolve(m.result);});
          child.send({op,data});
        });}};
      children.add(actor);
      await actor.ask('init',{dir,key});
      return actor;
    }
    async function kill(...actors){
      for(const x of actors)x.child.kill('SIGKILL');
      for(const x of actors){assert.equal(await x.done,'SIGKILL');children.delete(x);}
    }
    try {
      const custodian=await start('custodian'),key=await custodian.ask('key');
      const session=B.enroll(store,anchor,evidence,key);
      const initial=session.read();
      const registration={record:session.record,pin:session.pin,initial,dir:ledger,store};
      await custodian.ask('enroll',registration);
      assert.deepEqual(fs.readdirSync(ledger),[]);
      const supervisor=await start('supervisor',key),writer=await start('writer',key),witness=await start('witness',key);
      await writer.ask('zero');
      const snapshot=fresh('backup');
      for(const [name,src] of [['ledger',ledger],['store',store]])fs.cpSync(src,path.join(snapshot,name),{recursive:true});
      async function restart(expected,label){
        const next=await start('supervisor',key);
        const proof=await custodian.ask('attest',await next.ask('challenge'));
        const result=await next.ask('resume',proof);
        assert.deepEqual(result,outcome(expected));
        check(label+' gives '+expected,true);
        await kill(next);
      }
      if(boundary!=='zero'){
        const permit=await custodian.ask('intent');
        if(boundary!=='intent'){
          await writer.ask('reserve');
          if(boundary!=='ledger'){
            if(boundary==='persisted'){
              check('public pin alone cannot advance',await witness.ask('advance',{change:permit.change})==='caller_refused');
              check('permit cannot be redirected',await witness.ask('advance',{...permit,change:{...permit.change,next:'b'.repeat(64)}})==='caller_refused');
            }
            assert.equal(await witness.ask('advance',permit),'persisted');
            if(boundary!=='persisted'){
              const acknowledgement=await witness.ask('reply');
              assert.equal(await supervisor.ask('receive',acknowledgement),'received_unconfirmed');
              if(boundary==='recorded'){
                const head=await custodian.ask('ack',acknowledgement);
                assert.deepEqual(await supervisor.ask('confirm',head),outcome('resume_blocked'));
              }
            }
          }
        }
      }
      await kill(supervisor,witness,writer);
      await restart(['zero','recorded'].includes(boundary)?'resume_blocked':'uncertain_forward','family SIGKILL after '+boundary);
      if(boundary==='persisted'){
        const state=C.stateAt(dir,key);
        check('extra signed checkpoint has a forward reason',C.witness(state.start,state.ack).reason==='uncertain_forward');
      }
      if(boundary==='zero'){
        const other=B.role({mode:'authority',anchor,evidence:{...evidence,controller:key},key:session.record.state.key});
        check('second authority refused for held account',await custodian.ask('enroll',{...registration,...other})==='prior_enrollment_exists');
        const binding=path.join(store,'binding');
        fs.writeFileSync(binding,JSON.stringify(other.pin.id)+'\n');
        await restart('bootstrap_mismatch','substituted binding');
        fs.writeFileSync(binding,JSON.stringify(session.pin.id)+'\n');
        const keyfile=path.join(store,'lab-key'),held=path.join(snapshot,'removed');
        fs.renameSync(keyfile,held);
        await restart('witness_lost','key absent');
        fs.renameSync(held,keyfile);
        await restart('witness_lost','restored key after supervisor replacement');
      }
      if(['ledger','recorded'].includes(boundary)){
        for(const [name,dest] of [['ledger',ledger],['store',store]]){
          fs.renameSync(dest,path.join(snapshot,'preserved-'+name));
          fs.cpSync(path.join(snapshot,name),dest,{recursive:true});
        }
        await restart(boundary==='ledger'?'uncertain_forward':'rollback_suspected','joint restore after '+boundary);
      }
    } finally {
      await kill(...children);
      for(const root of roots)fs.rmSync(root,{recursive:true,force:true});
    }
  }
  if(real)return checks;
  fs.writeFileSync(path.join(__dirname,'results/relay-custodian-tests.json'),JSON.stringify({passed:checks.length,checks,scope:'Synthetic built-in-only process suite. No chain or wallet.'},null,2)+'\n');
}
