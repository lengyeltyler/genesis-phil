// Research transport only: separate processes on one host, not an air gap.
const {spawn}=require('node:child_process'),path=require('node:path');
exports.worker=input=>new Promise((resolve,reject)=>{
 const child=spawn(process.execPath,[path.join(__dirname,'signer-worker.cjs')],{cwd:process.cwd(),stdio:['pipe','pipe','pipe']});
 let out='';child.stdout.on('data',b=>out+=b);child.stderr.resume();
 child.on('error',()=>reject(new Error('test signer process failed')));
 child.on('close',code=>{if(code!==0)return reject(new Error('test signer refused request or backup'));try{resolve(JSON.parse(out));}catch{reject(new Error('invalid signer reply'));}});
 child.stdin.end(JSON.stringify(input));
});
