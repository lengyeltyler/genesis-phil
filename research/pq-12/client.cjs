const fs=require('node:fs'),http=require('node:http'),assert=require('node:assert/strict');
function connect(file){
 const stat=fs.lstatSync(file);assert(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<4096,'invalid connection file');assert.equal(stat.mode&0o077,0,'connection file must be private');if(process.getuid)assert.equal(stat.uid,process.getuid(),'connection file owner');
 const c=JSON.parse(fs.readFileSync(file,'utf8'));assert.equal(c.schema,'Phil.PQ12.LocalConnection.v1');assert(/^[0-9a-f]{64}$/.test(c.token)&&/^[0-9a-f]{32}$/.test(c.sessionId));assert(Number.isInteger(c.port)&&c.port>0&&c.port<65536);
 function call(action,params={}){return new Promise((resolve,reject)=>{
  const body=JSON.stringify({...params,action,sessionId:c.sessionId});
  const req=http.request({hostname:'127.0.0.1',port:c.port,path:'/v1',method:'POST',headers:{Authorization:'Bearer '+c.token,'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}},res=>{
   let text='',size=0;res.on('data',b=>{size+=b.length;if(size>2*1024*1024){res.destroy(new Error('response too large'));return;}text+=b;});res.on('error',reject);res.on('end',()=>{try{const value=JSON.parse(text);if(res.statusCode!==200)throw new Error(value.error||'node refused');resolve(value.result);}catch(err){reject(err);}});
  });req.setTimeout(120000,()=>req.destroy(new Error('Node response timed out; submission may be unknown. Reconnect and check before retrying.')));req.on('error',reject);req.end(body);
 });}
 return {call,sessionId:c.sessionId};
}
module.exports={connect};
