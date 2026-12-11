const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),http=require('node:http'),{fork}=require('node:child_process'),{connect}=require('./client.cjs');
async function main(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'phil-pq12-')),dir=path.join(root,'session'),checks=[],evidence=[];
 const node=fork(path.join(__dirname,'server.cjs'),[dir,'--test'],{stdio:['ignore','pipe','pipe','ipc']});let stderr='';node.stderr.on('data',b=>stderr+=b);node.stdout.resume();
 const file=await new Promise((resolve,reject)=>{node.once('message',m=>resolve(m.file));node.once('exit',code=>reject(new Error('node failed '+code+' '+stderr)));});
 const client=connect(file);let stopped=false;
 function run(action,params={},crashAfterResponse=false,connection=file){return new Promise((resolve,reject)=>{
  const child=fork(path.join(__dirname,'client-worker.cjs'),[],{stdio:['ignore','ignore','ignore','ipc']});let result,error;
  child.on('message',m=>{result=m.result;error=m.error;});child.on('error',reject);child.on('exit',code=>{if(code===23&&crashAfterResponse)resolve({crashed:true});else if(code===0){evidence.push({action,process:child.pid,state:result?.state||null});resolve(result);}else reject(new Error(error||'client exited '+code));});child.send({file:connection,action,params,crashAfterResponse});
 });}
 async function refuses(name,fn){await assert.rejects(fn);checks.push(name);}
 try{
  const info=await run('info');assert.equal(info.sessionId,client.sessionId);checks.push('fresh client connects to existing session');
  const op=await run('prepare',{kind:'eth'}),review=await run('review',{id:op.id});assert.equal(review.state,'reviewed');checks.push('prepared request survives client exit and reopen');
  await refuses('wrong signer approval rejected across transport',()=>run('sign',{id:op.id,slot:0,approval:'NO'}));
  assert.equal((await run('sign',{id:op.id,slot:0,approval:'APPROVE '+review.digest})).state,'partially_signed');assert.equal((await run('list'))[0].state,'partially_signed');checks.push('partial quorum survives client restart');
  await refuses('partial quorum cannot submit',()=>run('submit',{id:op.id,approval:'SUBMIT '+op.id}));
  assert.equal((await run('sign',{id:op.id,slot:2,approval:'APPROVE '+review.digest})).state,'signed');checks.push('second independent client completes same intent');
  await refuses('submission needs explicit approval',()=>run('submit',{id:op.id,approval:'YES'}));
  assert((await run('submit',{id:op.id,approval:'SUBMIT '+op.id},true)).crashed);checks.push('interface process terminated after submission response');
  const recovered=await run('check',{id:op.id});assert.equal(recovered.state,'confirmed_local');checks.push('reopened interface reconciles submitted transaction');
  await refuses('reopened interface refuses duplicate submission',()=>run('submit',{id:op.id,approval:'SUBMIT '+op.id}));
  const rev=await run('prepare',{kind:'revoke'}),rr=await run('review',{id:rev.id});for(const slot of [0,2])await run('sign',{id:rev.id,slot,approval:'APPROVE '+rr.digest});
  await run('test-interrupt');await refuses('saved-before-send interruption is surfaced to interface',()=>run('submit',{id:rev.id,approval:'SUBMIT '+rev.id}));
  const unknown=await run('check',{id:rev.id});assert.equal(unknown.state,'submission_unknown');assert.equal((await run('retry',{id:rev.id,approval:'REBROADCAST '+unknown.hash})).hash,unknown.hash);assert.equal((await run('check',{id:rev.id})).state,'confirmed_local');checks.push('reopened interface explicitly retries exact saved transaction');
  const cfg=JSON.parse(fs.readFileSync(file)),bad=path.join(root,'bad.json');fs.writeFileSync(bad,JSON.stringify({...cfg,token:'00'.repeat(32)}),{mode:0o600});await refuses('wrong service credential rejected',()=>run('list',{},false,bad));
  fs.writeFileSync(bad,JSON.stringify({...cfg,sessionId:'00'.repeat(16)}));await refuses('wrong session identity rejected',()=>run('list',{},false,bad));
  fs.writeFileSync(bad,JSON.stringify(cfg));fs.chmodSync(bad,0o644);await refuses('readable-by-others connection file rejected',async()=>connect(bad));
  const status=await new Promise((resolve,reject)=>{const req=http.request({host:'127.0.0.1',port:cfg.port,path:'/v1',method:'POST',headers:{Authorization:'Bearer '+cfg.token,Origin:'https://example.com'}},res=>{res.resume();resolve(res.statusCode);});req.on('error',reject);req.end('{}');});assert.equal(status,403);checks.push('browser-origin requests refused even with credential');
  await refuses('arbitrary node RPC not exposed',()=>run('eth_sendTransaction',{}));
  assert.equal((await run('info')).sessionId,info.sessionId);assert.equal(node.exitCode,null);checks.push('same separate node survived all interface exits');
  await client.call('stop',{approval:'STOP '+client.sessionId});await new Promise(resolve=>node.exitCode!==null?resolve():node.once('exit',resolve));stopped=true;
  await refuses('stopped node fails closed instead of creating replacement chain',()=>run('info'));
  fs.writeFileSync(path.join(__dirname,'results/resume.json'),JSON.stringify({schema:'Phil.PQ12.ResumeEvidence.v1',checks,processEvidence:evidence,limits:'Interface process restart only. Separate disposable node and same-host signers stay alive. Node restart, power loss and hardware isolation not covered.'},null,2)+'\n');console.log(JSON.stringify({passed:checks.length,checks},null,2));
 }finally{if(!stopped){try{await client.call('stop',{approval:'STOP '+client.sessionId});}catch{node.kill();}}fs.rmSync(root,{recursive:true,force:true});}
}
main().catch(err=>{console.error(err);process.exitCode=1;});
