// Process-isolation test driver. Parent owns the surviving disposable chain.
const J=require('./journal.cjs');let next=0;const waiting=new Map();
process.on('message',async m=>{
 if(m.type==='reply'){const p=waiting.get(m.id);waiting.delete(m.id);m.error?p.reject(new Error(m.error)):p.resolve(m.result);return;}
 if(m.type!=='start')return;
 const rpc=(method,args)=>new Promise((resolve,reject)=>{const id=++next;waiting.set(id,{resolve:result=>{if(m.crashAfterSend&&method==='eth_sendRawTransaction')process.exit(23);resolve(result);},reject});process.send({type:'rpc',id,method,args});});
 try{const result=await (m.op==='broadcast'?J.broadcast(m.file,m.trusted,rpc,m.approval):J.reconcile(m.file,m.trusted,rpc));process.send({type:'result',result},()=>process.exit(0));}
 catch(err){process.send({type:'error',error:err.message},()=>process.exit(1));}
});
