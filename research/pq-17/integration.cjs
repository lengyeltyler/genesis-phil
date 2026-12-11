const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto'),assert=require('node:assert/strict'),{fork}=require('node:child_process'),{connect}=require('../pq-12/client.cjs'),D=require('../pq-16/storage.cjs'),L=require('./lock.cjs'),R=require('./recovery.cjs');
// PQ-17: synthetic locks use complete PQ-17 owner records (legacy formats are refused by design).
const ownerFor=(pid,lock)=>{const me=L.self();return JSON.stringify({schema:L.SCHEMA,purpose:'integration-fixture',lock,instance:require('node:crypto').randomBytes(16).toString('hex'),platform:me.platform,hostId:me.hostId,bootId:me.bootId,pidNamespace:me.pidNamespace,pid,processStart:pid===process.pid?me.processStart:'exited-test-owner',createdAt:new Date().toISOString()});};
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'phil-pq13-')),dir=path.join(root,'session'),password=crypto.randomBytes(32).toString('hex'),checks=[],evidence=[];let chainProcess,service;
 function start(script,args,initial){return new Promise((resolve,reject)=>{const p=fork(path.join(__dirname,script),args,{stdio:['ignore','ignore','pipe','ipc']});let err='';p.stderr.on('data',b=>err+=b);p.once('error',reject);p.once('message',m=>{if(m.ready)resolve({process:p,file:m.file});});p.once('exit',code=>reject(new Error('startup failed '+code+': '+err)));if(initial)p.send(initial);});}
 const end=p=>new Promise(r=>p.exitCode!==null||p.signalCode!==null?r():p.once('exit',r));
 async function stop(c){await c.call('stop',{approval:'STOP '+c.sessionId});await end(service);service=null;}
 async function resume(chainFile){const s=await start('server.cjs',[dir,chainFile,'--test']);service=s.process;return connect(s.file);}
 async function refuses(name,fn){await assert.rejects(fn);checks.push(name);}
 try{
  const ch=await start('../pq-13/chain.cjs',[path.join(root,'chain')]);chainProcess=ch.process;
  let s=await start('server.cjs',[dir,ch.file,'--create','--test'],{createPassword:password});service=s.process;let c=connect(s.file);
  const info=await c.call('info');assert(info.locked);assert.equal(R.inspect(dir,password).canQuarantine,false);checks.push('live coordinator prevents offline recovery');await refuses('service starts locked',()=>c.call('list'));
  const before=fs.readFileSync(path.join(dir,'keys.json'));await refuses('wrong unlock password refused',()=>c.call('unlock',{password:'incorrect-password-value'}));assert.deepEqual(fs.readFileSync(path.join(dir,'keys.json')),before);checks.push('failed unlock does not rewrite vault');
  await c.call('unlock',{password});const op=await c.call('prepare',{kind:'eth'}),r=await c.call('review',{id:op.id});await c.call('sign',{id:op.id,slot:0,approval:'APPROVE '+r.digest});
  assert(!fs.readFileSync(path.join(dir,'keys.json'),'utf8').includes(password));checks.push('unlock password is absent from persisted ciphertext');
  const old=c;await stop(c);c=await resume(ch.file);assert((await c.call('info')).locked);assert.equal((await c.call('info')).account,info.account);checks.push('coordinator restart retains account and starts locked');
  await refuses('previous service connection cannot authorize new service',()=>old.call('info'));
  await c.call('unlock',{password});let recovered=(await c.call('list'))[0];assert.equal(recovered.state,'partially_signed');assert.deepEqual(recovered.signers,[0]);assert.equal(recovered.digest,r.digest);checks.push('partial approvals and exact digest restored from encrypted vault');
  await c.call('sign',{id:op.id,slot:2,approval:'APPROVE '+r.digest});await c.call('submit',{id:op.id,approval:'SUBMIT '+op.id});await stop(c);
  c=await resume(ch.file);await c.call('unlock',{password});recovered=(await c.call('list'))[0];assert.equal(recovered.state,'confirmed_local');evidence.push({phase:'restart-after-send',account:info.account,hash:recovered.hash,state:recovered.state});checks.push('unlock reconciles saved submission against surviving chain');
  await refuses('restarted coordinator refuses duplicate submission',()=>c.call('submit',{id:op.id,approval:'SUBMIT '+op.id}));
  await c.call('lock');await refuses('explicit relock prevents signing and request access',()=>c.call('list'));await c.call('unlock',{password});
  const rev=await c.call('prepare',{kind:'revoke'}),rr=await c.call('review',{id:rev.id});for(const slot of [0,2])await c.call('sign',{id:rev.id,slot,approval:'APPROVE '+rr.digest});
  const beforeOperationFile=path.join(dir,'operations',rev.id+'.json'),vaultBeforeJournal=fs.readFileSync(beforeOperationFile);await c.call('test-crash-after-journal');const deadPid=service.pid;
  await refuses('crash after journal write interrupts submit',()=>c.call('submit',{id:rev.id,approval:'SUBMIT '+rev.id}));await end(service);assert.equal(service.exitCode,24);service=null;
  assert.deepEqual(fs.readFileSync(beforeOperationFile),vaultBeforeJournal);checks.push('transaction journal survives without a coordinator vault update');
  await refuses('abandoned service lock blocks restart',()=>start('server.cjs',[dir,ch.file,'--test']));assert.equal(D.read(path.join(dir,'service.lock')).pid,deadPid);
  // Read-only diagnosis and evidence-preserving clearance replace manual unlink.
  const vaultPath=path.join(dir,'keys.json'),savedVault=fs.readFileSync(vaultPath),statePath=path.join(dir,'signers/state/0.json'),witnessPath=path.join(dir,'signers/witness/0.json'),savedWitness=fs.readFileSync(witnessPath);
  const diagnostic=R.inspect(dir,password);assert(diagnostic.canQuarantine);checks.push('stopped coordinator with consistent files produces a clearance plan');
  assert.deepEqual(fs.readFileSync(vaultPath),savedVault);assert.deepEqual(fs.readFileSync(witnessPath),savedWitness);checks.push('diagnosis leaves vault and witness bytes unchanged');
  assert(!R.inspect(dir,'incorrect-password-value').canQuarantine);checks.push('incorrect recovery password cannot authorize clearance');
  await refuses('wrong plan confirmation refused',async()=>R.quarantine(dir,password,diagnostic.id,'YES'));
  const badWitness=JSON.parse(savedWitness);badWitness.ciphertextHash='00'.repeat(32);D.atomic(witnessPath,badWitness);const mismatch=R.inspect(dir,password);assert(!mismatch.canQuarantine&&mismatch.issues.some(i=>i.code==='SIGNER_PAIR_UNVERIFIED'));checks.push('mismatched signer witness blocks clearance without repair');
  await refuses('changed files invalidate previous clearance plan',async()=>R.quarantine(dir,password,diagnostic.id,'QUARANTINE '+diagnostic.id));fs.writeFileSync(witnessPath,savedWitness);
  const signerLock=statePath+'.lock';fs.writeFileSync(signerLock,ownerFor(process.pid,'0.json.lock'),{mode:0o600});assert(!R.inspect(dir,password).canQuarantine);checks.push('live signer owner instance blocks clearance');fs.unlinkSync(signerLock);
  const writeLock=path.join(dir,'journal',rev.id+'.json.lock');fs.writeFileSync(writeLock,'',{mode:0o600});assert(!R.inspect(dir,password).canQuarantine);checks.push('legacy empty writer lock blocks clearance');fs.unlinkSync(writeLock);
  const journalPath=path.join(dir,'journal',rev.id+'.json'),savedJournal=fs.readFileSync(journalPath);fs.writeFileSync(journalPath,'{broken');assert(R.inspect(dir,password).issues.some(i=>i.code==='JOURNAL_UNVERIFIED'));checks.push('malformed journal preserved and reported');fs.writeFileSync(journalPath,savedJournal);
  fs.renameSync(witnessPath,witnessPath+'.saved');fs.symlinkSync(witnessPath+'.saved',witnessPath);assert(!R.inspect(dir,password).canQuarantine);checks.push('symlinked witness fails closed');fs.unlinkSync(witnessPath);fs.renameSync(witnessPath+'.saved',witnessPath);
  const actionLock=journalPath+'.action-lock';fs.writeFileSync(actionLock,ownerFor(deadPid,'action-lock'),{mode:0o600});fs.writeFileSync(signerLock,ownerFor(deadPid,'0.json.lock'),{mode:0o600});
  const plan=R.inspect(dir,password);assert(plan.canQuarantine);const evidenceBefore=Object.fromEntries(plan.locks.map(l=>[l.file,fs.readFileSync(path.join(dir,l.file))]));
  const moved=R.quarantine(dir,password,plan.id,'QUARANTINE '+plan.id);assert.equal(moved.quarantined.length,3);
  for(const [file,bytes]of Object.entries(evidenceBefore)){assert(!fs.existsSync(path.join(dir,file)));assert.deepEqual(fs.readFileSync(path.join(moved.evidence,file.replaceAll('/','__'))),bytes);}
  assert.deepEqual(fs.readFileSync(vaultPath),savedVault);assert.deepEqual(fs.readFileSync(witnessPath),savedWitness);assert.deepEqual(fs.readFileSync(journalPath),savedJournal);checks.push('three stopped-owner locks quarantined byte-for-byte without changing signed state');
  assert(!R.inspect(dir,password).canQuarantine);checks.push('repeat clearance finds no locks to move');
  c=await resume(ch.file);await c.call('unlock',{password});const unknown=(await c.call('list')).find(x=>x.id===rev.id);assert.equal(unknown.state,'submission_unknown');checks.push('terminated coordinator imports orphaned journal into original signed intent');
  await c.call('retry',{id:rev.id,approval:'REBROADCAST '+unknown.hash});const done=await c.call('check',{id:rev.id});assert.equal(done.state,'confirmed_local');assert.equal(done.hash,unknown.hash);evidence.push({phase:'restart-and-exact-retry',hash:done.hash,state:done.state});checks.push('restored request rebroadcasts identical transaction hash');
  await refuses('second coordinator cannot open active session',()=>start('server.cjs',[dir,ch.file,'--test']));
  await stop(c);chainProcess.kill();await end(chainProcess);chainProcess=null;
  fs.writeFileSync(path.join(__dirname,'results/integration.json'),JSON.stringify({schema:'Phil.PQ16.IntegrationRegression.v1',checks,evidence,limits:'Coordinator restarts against a surviving separate local EVM. Same-host encrypted lab vault, no power-loss or full-chain restart guarantee. Guided recovery quarantines stopped-owner locks and preserves all vault/witness/journal bytes.'},null,2)+'\n');console.log(JSON.stringify({passed:checks.length,checks},null,2));
 }finally{if(service){service.kill();await end(service);}if(chainProcess){chainProcess.kill();await end(chainProcess);}fs.rmSync(root,{recursive:true,force:true});}
}
main().catch(err=>{console.error(err);process.exitCode=1;});
