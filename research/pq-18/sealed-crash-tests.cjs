'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const S=require('./sealed-journal-store.cjs'),F=require('./evidence-files.cjs');const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'phil-sealed-crash-')),checks=[];fs.chmodSync(root,0o700);
function data(dir){return Object.fromEntries(['metadata.json','record.json','transaction.staging','record.json.staging'].filter(n=>fs.existsSync(path.join(dir,n))).map(n=>[n,F.sha(fs.readFileSync(path.join(dir,n)))]));}
try{for(const point of ['afterStage','afterTemp','afterRecord','afterClear']){
 const dir=path.join(root,point);fs.mkdirSync(dir,{mode:0o700});const out=spawnSync(process.execPath,[path.join(__dirname,'sealed-crash-worker.cjs'),dir,point],{encoding:'utf8',timeout:30000});assert.equal(out.status,91,out.stderr);const options=JSON.parse(fs.readFileSync(path.join(dir,'fixture-control.json'))),s=S.open(options);
 try{assert.throws(()=>s.read());const before=data(options.directory),review=s.reviewLock();assert(review.eligible);assert.throws(()=>s.quarantineLock({id:review.id,confirmation:'wrong'}));s.quarantineLock({id:review.id,confirmation:'QUARANTINE-SEALED-JOURNAL '+review.id});assert.deepEqual(data(options.directory),before);
 const archive=path.join(options.directory,'recovery-evidence'),lock=fs.readdirSync(archive).find(n=>n.endsWith('.lock'));assert.equal(F.sha(fs.readFileSync(path.join(archive,lock))),review.lockHash);
 if(point!=='afterClear'){assert.throws(()=>s.read());const r=s.reviewRecovery();s.recover({id:r.id,confirmation:'RECOVER-SEALED-JOURNAL '+r.id});}
 const r=s.read();assert.equal(r.revision,2);assert.equal(r.journal.state,'confirmed_local');assert(r.journal.lastInclusion);assert(!fs.existsSync(path.join(options.directory,'transaction.staging')));checks.push(point);console.log('PASS real process exit and reviewed recovery at '+point);
 }finally{s.close();}
}
fs.writeFileSync(path.join(__dirname,'results/sealed-crash-tests.json'),JSON.stringify({passed:checks.length,checks,platform:process.platform,node:process.version,scope:'Actual child exit at four durable write boundaries, stopped-lock quarantine and authenticated staged recovery. No power loss, real reboot, interrupted initialization/guard/quarantine recovery or live wallet.'},null,2)+'\n');
}finally{fs.rmSync(root,{recursive:true,force:true});}
