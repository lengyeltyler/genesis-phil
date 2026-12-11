const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('package.json')),E=require('./encoding.cjs'),{e}=E;
const key=(password,salt)=>crypto.scryptSync(password,Buffer.from(salt,'hex'),32,{N:16384,r:8,p:1,maxmem:64*1024*1024});
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 const sph=(await import(req.resolve('@noble/post-quantum/slh-dsa.js'))).slh_dsa_sha2_128s;
 if(input.op==='create'){
  const pair=sph.keygen(),pk=e.hexlify(pair.publicKey),salt=crypto.randomBytes(16).toString('hex'),iv=crypto.randomBytes(12),k=key(input.password,salt);
  try{
   const cipher=crypto.createCipheriv('aes-256-gcm',k,iv);cipher.setAAD(Buffer.from('Phil.PQ03.TestBackup.v1:'+pk));
   const ciphertext=Buffer.concat([cipher.update(pair.secretKey),cipher.final()]);
   process.stdout.write(JSON.stringify({pk,backup:{version:1,pk,salt,iv:iv.toString('hex'),tag:cipher.getAuthTag().toString('hex'),ciphertext:ciphertext.toString('hex')}}));
  }finally{pair.secretKey.fill(0);k.fill(0);}return;
 }
 assert.equal(input.op,'restore-sign');const b=input.backup;assert.equal(b.version,1);
 const k=key(input.password,b.salt);let secret;
 try{
  const decipher=crypto.createDecipheriv('aes-256-gcm',k,Buffer.from(b.iv,'hex'));decipher.setAAD(Buffer.from('Phil.PQ03.TestBackup.v1:'+b.pk));decipher.setAuthTag(Buffer.from(b.tag,'hex'));
  secret=Buffer.concat([decipher.update(Buffer.from(b.ciphertext,'hex')),decipher.final()]);
  const r=input.request;assert.equal(r.schema,'Phil.PQ.ControlEnvelope.v1');assert.equal(r.environment.chain,31337,'lab chain only');
  const proposal=E.change(r.environment,r.header,r.nextKeys);assert.equal(proposal.digest,r.expectedDigest,'request mismatch');
  assert([0,1,2].includes(input.slot));assert(['approval','possession'].includes(input.role));
  const isPop=input.role==='possession';assert.equal(b.pk,isPop?r.nextKeys[input.slot]:r.environment.keys[input.slot]);
  const digest=isPop?E.possession(proposal.digest,input.slot):proposal.digest,context=isPop?E.popContext:E.controlContext;
  const sig=sph.sign(e.getBytes(digest),secret,{context:Buffer.from(context)});
  assert(sph.verify(sig,e.getBytes(digest),e.getBytes(b.pk),{context:Buffer.from(context)}));
  process.stdout.write(JSON.stringify({pk:b.pk,role:input.role,slot:input.slot,proposal:proposal.digest,signedDigest:digest,context,locallyVerified:true,sig:e.hexlify(sig)}));
 }finally{k.fill(0);if(secret)secret.fill(0);}
}
main().catch(()=>{process.stderr.write('Test signer refused request or backup.\n');process.exitCode=1;});
