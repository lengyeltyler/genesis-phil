const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');process.chdir(path.join(__dirname,'../pq-01'));
const D=require('../pq-16/storage.cjs'),{openLab}=require('./workflow.cjs');
(async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'phil-pq16-legacy-'));try{
 D.atomic(path.join(dir,'metadata.json'),{enrollment:{},keys:[],trusted:{}});const original=fs.readFileSync(path.join(dir,'metadata.json'));let called=false;
 await assert.rejects(()=>openLab({directory:dir,rpc:async()=>{called=true;throw new Error('unexpected RPC');}}),/legacy formats are not auto-migrated/);assert(!called);assert.deepEqual(fs.readdirSync(dir),['metadata.json']);assert.deepEqual(fs.readFileSync(path.join(dir,'metadata.json')),original);
 const checks=['legacy session refused before RPC or initialization','legacy metadata unchanged and no new records created'];fs.writeFileSync(path.join(__dirname,'results/compatibility.json'),JSON.stringify({checks},null,2)+'\n');console.log(JSON.stringify({passed:checks.length,checks}));
}finally{fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
