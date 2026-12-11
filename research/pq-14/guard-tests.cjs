const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),R=require('./recovery.cjs');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'phil-pq14-guard-')),checks=[];fs.chmodSync(dir,0o700);
try{
 const guard=path.join(dir,'recovery.guard');fs.writeFileSync(guard,'operator evidence',{mode:0o600});
 assert.throws(()=>R.acquireService(dir));checks.push('recovery guard excludes service startup');
 assert.throws(()=>R.inspect(dir,'unused-test-password'));assert.equal(fs.readFileSync(guard,'utf8'),'operator evidence');checks.push('existing recovery guard preserved on refusal');fs.unlinkSync(guard);
 const release=R.acquireService(dir),before=fs.readFileSync(path.join(dir,'service.lock'));
 assert(!R.inspect(dir,'unused-test-password').canQuarantine);assert.deepEqual(fs.readFileSync(path.join(dir,'service.lock')),before);checks.push('live service lock is preserved without vault inspection');
 assert.throws(()=>R.acquireService(dir));checks.push('second service lease refused');release();assert(!fs.existsSync(path.join(dir,'service.lock')));checks.push('own service lease can be released cleanly');
 fs.chmodSync(dir,0o755);assert.throws(()=>R.inspect(dir,'unused-test-password'));checks.push('nonprivate session directory refused');
 fs.writeFileSync(path.join(__dirname,'results/guards.json'),JSON.stringify({checks},null,2)+'\n');console.log(JSON.stringify({passed:checks.length,checks},null,2));
}finally{fs.rmSync(dir,{recursive:true,force:true});}
