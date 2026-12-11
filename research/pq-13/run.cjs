const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{fork}=require('node:child_process'),{connect}=require('../pq-12/client.cjs'),D=require('./storage.cjs');
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'phil-pq13-')),dir=path.join(root,'session'),password=crypto.randomBytes(32).toString('hex'),checks=[],evidence=[];let chainProcess,service;
 function start(script,args,initial){return new Promise((resolve,reject)=>{const p=fork(path.join(__dirname,script),args,{stdio:['ignore','ignore','pipe','ipc']});let err='';p.stderr.on('data',b=>err+=b);p.once('error',reject);p.once('message',m=>{if(m.ready)resolve({process:p,file:m.file});});p.once('exit',code=>reject(new Error('startup failed '+code+': '+err)));if(initial)p.send(initial);});}
 const end=p=>new Promise(r=>p.exitCode!==null||p.signalCode!==null?r():p.once('exit',r));
 async function stop(c){await c.call('stop',{approval:'STOP '+c.sessionId});await end(service);service=null;}
 async function resume(chainFile){const s=await start('server.cjs',[dir,chainFile,'--test']);service=s.process;return connect(s.file);}
 async function refuses(name,fn){await assert.rejects(fn);checks.push(name);}
 try{
  const ch=await start('chain.cjs',[path.join(root,'chain')]);chainProcess=ch.process;
  let s=await start('server.cjs',[dir,ch.file,'--create','--test'],{createPassword:password});service=s.process;let c=connect(s.file);
  const info=await c.call('info');assert(info.locked);await refuses('service starts locked',()=>c.call('list'));
  const before=fs.readFileSync(path.join(dir,'vault.json'));await refuses('wrong unlock password refused',()=>c.call('unlock',{password:'incorrect-password-value'}));assert.deepEqual(fs.readFileSync(path.join(dir,'vault.json')),before);checks.push('failed unlock does not rewrite vault');
  await c.call('unlock',{password});const op=await c.call('prepare',{kind:'eth'}),r=await c.call('review',{id:op.id});await c.call('sign',{id:op.id,slot:0,approval:'APPROVE '+r.digest});
  assert(!fs.readFileSync(path.join(dir,'vault.json'),'utf8').includes(password));checks.push('unlock password is absent from persisted ciphertext');
  const old=c;await stop(c);c=await resume(ch.file);assert((await c.call('info')).locked);assert.equal((await c.call('info')).account,info.account);checks.push('coordinator restart retains account and starts locked');
  await refuses('previous service connection cannot authorize new service',()=>old.call('info'));
  await c.call('unlock',{password});let recovered=(await c.call('list'))[0];assert.equal(recovered.state,'partially_signed');assert.deepEqual(recovered.signers,[0]);assert.equal(recovered.digest,r.digest);checks.push('partial approvals and exact digest restored from encrypted vault');
  await c.call('sign',{id:op.id,slot:2,approval:'APPROVE '+r.digest});await c.call('submit',{id:op.id,approval:'SUBMIT '+op.id});await stop(c);
  c=await resume(ch.file);await c.call('unlock',{password});recovered=(await c.call('list'))[0];assert.equal(recovered.state,'confirmed_local');evidence.push({phase:'restart-after-send',account:info.account,hash:recovered.hash,state:recovered.state});checks.push('unlock reconciles saved submission against surviving chain');
  await refuses('restarted coordinator refuses duplicate submission',()=>c.call('submit',{id:op.id,approval:'SUBMIT '+op.id}));
  await c.call('lock');await refuses('explicit relock prevents signing and request access',()=>c.call('list'));await c.call('unlock',{password});
  const rev=await c.call('prepare',{kind:'revoke'}),rr=await c.call('review',{id:rev.id});for(const slot of [0,2])await c.call('sign',{id:rev.id,slot,approval:'APPROVE '+rr.digest});
  const vaultBeforeJournal=fs.readFileSync(path.join(dir,'vault.json'));await c.call('test-crash-after-journal');const deadPid=service.pid;
  await refuses('crash after journal write interrupts submit',()=>c.call('submit',{id:rev.id,approval:'SUBMIT '+rev.id}));await end(service);assert.equal(service.exitCode,24);service=null;
  assert.deepEqual(fs.readFileSync(path.join(dir,'vault.json')),vaultBeforeJournal);checks.push('transaction journal survives without a coordinator vault update');
  await refuses('abandoned service lock blocks restart',()=>start('server.cjs',[dir,ch.file,'--test']));assert.equal(D.read(path.join(dir,'service.lock')).pid,deadPid);
  // Explicit test-operator action after observing the exact child process exit.
  fs.unlinkSync(path.join(dir,'service.lock'));c=await resume(ch.file);await c.call('unlock',{password});const unknown=(await c.call('list')).find(x=>x.id===rev.id);assert.equal(unknown.state,'submission_unknown');checks.push('terminated coordinator imports orphaned journal into original signed intent');
  await c.call('retry',{id:rev.id,approval:'REBROADCAST '+unknown.hash});const done=await c.call('check',{id:rev.id});assert.equal(done.state,'confirmed_local');assert.equal(done.hash,unknown.hash);evidence.push({phase:'restart-and-exact-retry',hash:done.hash,state:done.state});checks.push('restored request rebroadcasts identical transaction hash');
  await refuses('second coordinator cannot open active session',()=>start('server.cjs',[dir,ch.file,'--test']));
  await stop(c);chainProcess.kill();await end(chainProcess);chainProcess=null;
  fs.writeFileSync(path.join(__dirname,'results/restart.json'),JSON.stringify({schema:'Phil.PQ13.RestartEvidence.v1',checks,evidence,limits:'Coordinator restarts against a surviving separate local EVM. Same-host encrypted lab vault, no power-loss or full-chain restart guarantee. Stale lock removed only after observed child exit.'},null,2)+'\n');console.log(JSON.stringify({passed:checks.length,checks},null,2));
 }finally{if(service){service.kill();await end(service);}if(chainProcess){chainProcess.kill();await end(chainProcess);}fs.rmSync(root,{recursive:true,force:true});}
}
main().catch(err=>{console.error(err);process.exitCode=1;});
