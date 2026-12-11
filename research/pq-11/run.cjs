const {openLab}=require('./workflow.cjs'),J=require('./journal.cjs'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{fork}=require('node:child_process');
const checks=[],evidence=[];
async function main(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'phil-pq11-test-')),lab=await openLab({testing:true,journalDirectory:dir});
 const trusted=lab.testing.trusted,rpc=lab.testing.rpc;
 const approve=async(display,digest)=>{assert(display.includes(digest));return 'APPROVE '+digest;};
 async function signed(kind){const op=await lab.prepare(kind);await lab.sign(op.id,0,approve);return lab.sign(op.id,2,approve);}
 async function refuses(name,fn){await assert.rejects(fn);checks.push(name);}
 function child(op,file,options={}){return new Promise((resolve,reject)=>{
  const p=fork(path.join(__dirname,'recovery-worker.cjs'),[],{stdio:['ignore','ignore','pipe','ipc']}),log=[];let result,error;
  p.stderr.on('data',b=>log.push(b.toString()));p.on('error',reject);
  p.on('message',async m=>{if(m.type==='rpc'){try{const result=await rpc(m.method,m.args);if(p.connected)p.send({type:'reply',id:m.id,result});}catch(err){if(p.connected)p.send({type:'reply',id:m.id,error:err.message});}}else if(m.type==='result')result=m.result;else if(m.type==='error')error=m.error;});
  p.on('exit',code=>{if(options.crashAfterSend&&code===23)resolve({crashed:true,pid:p.pid});else if(code===0){evidence.push({process:p.pid,result});resolve(result);}else reject(new Error(error||log.join('')||'worker exited '+code));});
  p.send({type:'start',op,file,trusted,...options});
 });}
 try{
  const a=await signed('eth');lab.testing.interruptBeforeSend();await refuses('interruption after durable write prevents initial send',()=>lab.submit(a.id));
  const file=lab.list().find(x=>x.id===a.id).journal,r=J.read(file,trusted),raw=r.raw,hash=r.hash;
  assert.equal(await rpc('eth_getTransactionReceipt',[hash]),null);assert.equal(fs.statSync(file).mode&0o777,0o600);checks.push('journal precedes network submission and uses private file permissions');
  assert.equal((await child('reconcile',file)).state,'submission_unknown');checks.push('new process recovers hash without relay or wallet private keys');
  await refuses('retry requires exact hash confirmation',()=>child('broadcast',file,{approval:'YES'}));
  const crash=await child('broadcast',file,{approval:'REBROADCAST '+hash,crashAfterSend:true});assert(crash.crashed);
  assert.equal(J.read(file,trusted).state,'submission_unknown');checks.push('process terminated after accepted broadcast before status save');
  await refuses('abandoned action lock fails closed',()=>child('reconcile',file));
  fs.unlinkSync(file+'.action-lock');
  assert.equal((await child('reconcile',file)).state,'confirmed_local');assert.equal(J.read(file,trusted).raw,raw);checks.push('after explicit dead-worker lock clearance a fresh process finds the original receipt');
  await refuses('confirmed transaction cannot be rebroadcast',()=>child('broadcast',file,{approval:'REBROADCAST '+hash}));
  await lab.reconcile(a.id);
  const tamper=path.join(dir,'tamper.json'),original=fs.readFileSync(file);let changed=JSON.parse(original);changed.request.amount='1001';fs.writeFileSync(tamper,JSON.stringify(changed));await refuses('display intent tampering rejected against signed calldata',async()=>J.read(tamper,trusted));
  changed=JSON.parse(original);changed.hash='0x'+'00'.repeat(32);fs.writeFileSync(tamper,JSON.stringify(changed));await refuses('transaction hash tampering rejected',async()=>J.read(tamper,trusted));
  await refuses('wrong enrollment binding refused',async()=>J.read(file,{...trusted,account:'0x'+'11'.repeat(20)}));
  fs.writeFileSync(tamper,'{broken');await refuses('truncated journal fails closed',async()=>J.read(tamper,trusted));
  const link=path.join(dir,'link.json');fs.symlinkSync(file,link);await refuses('symlink journal refused',async()=>J.read(link,trusted));
  await refuses('different chain identity rejected',()=>J.reconcile(file,trusted,async(method,args)=>method==='eth_chainId'?'0x1':rpc(method,args)));
  const token=await signed('token');lab.testing.tokenFailure();await lab.submit(token.id);const tf=lab.list().find(x=>x.id===token.id).journal;
  assert.equal((await child('reconcile',tf)).state,'confirmed_failed_local');checks.push('restarted observer distinguishes asset failure from successful outer receipt');await lab.reconcile(token.id);await lab.testing.resetToken();
  const rev=await signed('revoke'),snap=await lab.testing.snapshot();await lab.submit(rev.id);const rf=lab.list().find(x=>x.id===rev.id).journal;
  assert.equal((await child('reconcile',rf)).state,'confirmed_local');await lab.testing.revert(snap);
  assert.equal((await child('reconcile',rf)).state,'reorged');checks.push('confirmation history survives process exit and detects removed revocation');
  const rr=J.read(rf,trusted);await refuses('reorged revocation cannot auto-rebroadcast',()=>child('broadcast',rf,{approval:'REBROADCAST '+rr.hash}));
  fs.writeFileSync(path.join(__dirname,'results/recovery.json'),JSON.stringify({schema:'Phil.PQ11.RecoveryEvidence.v1',checks,processEvidence:evidence,limits:'Disposable local chain survives worker termination; not full wallet/chain restart or power-loss validation. Abandoned lock cleared only after confirmed child exit.'},null,2)+'\n');console.log(JSON.stringify({passed:checks.length,checks},null,2));
 }finally{await lab.close();fs.rmSync(dir,{recursive:true,force:true});}
}
main().catch(err=>{console.error(err);process.exitCode=1;});
