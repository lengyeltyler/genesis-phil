const D=require('./storage.cjs'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'phil-pq13-vault-')),password=crypto.randomBytes(32).toString('hex'),value={sentinel:crypto.randomBytes(32).toString('hex')},checks=[];
try{
 const sealed=D.seal(value,password);assert.deepEqual(D.unseal(sealed,password),value);checks.push('authenticated vault round-trip');
 assert(!JSON.stringify(sealed).includes(value.sentinel));checks.push('plaintext absent from encoded vault');
 for(const field of ['ciphertext','tag','iv','salt']){const changed={...sealed,[field]:(sealed[field][0]==='0'?'1':'0')+sealed[field].slice(1)};assert.throws(()=>D.unseal(changed,password));checks.push('modified '+field+' rejected');}
 assert.throws(()=>D.unseal(sealed,'wrong password'));checks.push('wrong password rejected');
 const file=path.join(dir,'vault.json');D.atomic(file,sealed);assert.equal(fs.statSync(file).mode&0o777,0o600);assert.deepEqual(D.unseal(D.read(file),password),value);checks.push('private atomic file can be reopened');
 fs.chmodSync(file,0o644);assert.throws(()=>D.read(file));checks.push('broad file permissions rejected');
 console.log(JSON.stringify({passed:checks.length,checks},null,2));fs.writeFileSync(path.join(__dirname,'results/storage.json'),JSON.stringify({checks},null,2)+'\n');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
