// Same-host disposable node/signer service. No external chain or real-key import.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),assert=require('node:assert/strict');
process.chdir(path.join(__dirname,'../pq-01'));
const {openLab}=require('./workflow.cjs'),D=require('./storage.cjs'),{chain}=require('./rpc.cjs');
async function main(){
 const dir=path.resolve(process.argv[2]||'');assert(process.argv[2]&&process.argv[3],'provide session directory and chain connection file');
 const creating=process.argv.includes('--create');if(creating)fs.mkdirSync(dir,{mode:0o700});else assert(fs.existsSync(path.join(dir,'metadata.json')),'existing session required');
 const lock=path.join(dir,'service.lock');const lockFd=fs.openSync(lock,'wx',0o600);fs.writeFileSync(lockFd,JSON.stringify({pid:process.pid,owner:crypto.randomBytes(16).toString('hex')}));fs.fsyncSync(lockFd);
 const release=()=>{fs.closeSync(lockFd);fs.unlinkSync(lock);};
 let createPassword;
 if(creating){if(process.argv.includes('--test'))createPassword=await new Promise(resolve=>process.once('message',m=>resolve(m.createPassword)));else createPassword=await require('./secret.cjs').askSecret('Create lab unlock password (16+ characters): ');}
 const testing=process.argv.includes('--test'),sessionId=crypto.randomBytes(16).toString('hex'),token=crypto.randomBytes(32).toString('hex');
 let lab;try{lab=await openLab({testing,directory:dir,rpc:chain(process.argv[3]),createPassword});}catch(err){release();throw err;}createPassword=null;let stopping=false;
 const server=http.createServer(async(req,res)=>{
  const reply=(status,value)=>{if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));}};
  if(req.method!=='POST'||req.url!=='/v1'||req.headers.origin){reply(403,{error:'request refused'});req.resume();return;}
  const auth=req.headers.authorization||'';const want='Bearer '+token;
  if(auth.length!==want.length||!crypto.timingSafeEqual(Buffer.from(auth),Buffer.from(want))){reply(403,{error:'authentication required'});req.resume();return;}
  let body='',size=0;try{
   for await(const chunk of req){size+=chunk.length;assert(size<=16384,'request too large');body+=chunk.toString('utf8');}
   const input=JSON.parse(body);assert(input.sessionId===sessionId,'wrong session');assert(!stopping,'node stopping');
   const {action,id,slot,approval}=input;let result;
   switch(action){
    case 'info':result={sessionId,...lab.info(),scope:'Restartable coordinator; separate disposable chain must stay alive. Same-host test signers.'};break;
    case 'unlock':assert(typeof input.password==='string'&&input.password.length<=1024,'password required');try{result=await lab.unlock(input.password);}catch{throw new Error('Unlock failed; password, state, chain or locks require review.');}input.password=null;break;
    case 'lock':result=await lab.lock();break;
    case 'list':result=lab.list();break;
    case 'prepare':result=await lab.prepare(input.kind);break;
    case 'review':result=await lab.review(id);break;
    case 'sign':assert([0,2].includes(slot),'unknown signer');assert(typeof approval==='string'&&approval.length<100,'approval required');result=await lab.sign(id,slot,async()=>approval);break;
    case 'submit':assert.equal(approval,'SUBMIT '+id,'explicit submission approval required');result=await lab.submit(id);break;
    case 'check':result=await lab.reconcile(id);break;
    case 'retry':result=await lab.rebroadcast(id,approval);break;
    case 'test-crash-after-journal':assert(testing,'test action disabled');lab.testing.crashAfterJournal();result={armed:true};break;
    case 'test-interrupt':assert(testing,'test action disabled');lab.testing.interruptBeforeSend();result={armed:true};break;
    case 'stop':assert.equal(approval,'STOP '+sessionId,'explicit stop required');await lab.close();stopping=true;release();result={stopped:true};break;
    default:throw new Error('unknown action');
   }
   reply(200,{result});if(stopping)server.close(()=>{if(process.connected)process.disconnect();});
  }catch(err){reply(400,{error:String(err.message).slice(0,250)});}
 });
 server.requestTimeout=30000;server.headersTimeout=10000;
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const file=path.join(dir,'connection.json'),data={schema:'Phil.PQ12.LocalConnection.v1',sessionId,port:server.address().port,token};
 D.atomic(file,data);
 console.log('Restartable Phil coordinator ready (locked). Connection file: '+file);if(process.send)process.send({ready:true,file});
}
main().catch(err=>{console.error(err.message);process.exitCode=1;});
