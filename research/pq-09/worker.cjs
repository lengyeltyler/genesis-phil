// Test driver: input via stdin; automatic confirmation ONLY for disposable fixtures.
const fs=require('node:fs'),S=require('./signer.cjs');
(async()=>{const input=JSON.parse(fs.readFileSync(0,'utf8'));let result;
 if(input.op==='inspect')result=await S.inspect(input.paths,input.password);
 else if(input.op==='revoke')result=await S.signRevocation(input.paths,input.password,input.packet,async(_display,digest)=>'APPROVE '+digest,()=>input.now,input.fault);
 else if(input.op==='sign')result=await S.signTransfer(input.paths,input.password,input.packet,async(_display,digest)=>'APPROVE '+digest,()=>input.now,input.fault);
 else throw new Error('unknown worker operation');
 process.stdout.write(JSON.stringify(result));
})().catch(()=>{process.stderr.write('Lab signer refused request.\n');process.exitCode=1;});
