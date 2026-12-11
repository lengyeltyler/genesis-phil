'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const S=require('./sealed-journal-store.cjs'),C=require('./snapshot-classifier.cjs'),D=require('../pq-16/storage.cjs'),E=require('./coordinator-evidence.cjs'),F=require('./evidence-files.cjs'),{fixture}=require('./sealed-fixtures.cjs');
const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'phil-classifier-')),checks=[];
function files(dir){const out={};for(const n of fs.readdirSync(dir)){const p=path.join(dir,n);if(fs.lstatSync(p).isDirectory())Object.assign(out,files(p));else out[p]=F.sha(fs.readFileSync(p));}return out;}
(async()=>{let s;try{
 const f=await fixture(root);s=S.open(f.options);const first=s.envelope();f.source.include(1);s.advance({trusted:f.trusted,observation:await f.observation(s.read())});const second=s.envelope();
 const classify=(snapshot,current=second,over={})=>C.classify({snapshot,current,password:f.password,scope:f.options.scope,storeId:f.options.storeId,...over});
 const scan=()=>E.inspectEvidence({directory:f.dir,password:f.password,binding:f.binding,operationId:'1',signerPasswords:f.signerPasswords});
 async function test(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
 for(const [state,snapshot,current]of [['current',second,second],['export_pending',first,second],['snapshot_ahead',second,first],['missing',null,second]])await test('classifier '+state+' is read-only and non-executable',()=>{const before=files(root),r=classify(snapshot,current);assert.equal(r.state,state);assert.equal(r.executable,false);assert.deepEqual(files(root),before);});
 await test('wrong pinned identity is foreign or invalid',()=>assert.equal(classify(second,second,{storeId:'0'.repeat(64)}).state,'foreign_or_invalid'));
 await test('malformed ciphertext is foreign or invalid',()=>assert.equal(classify({...second,encrypted:{}}).state,'foreign_or_invalid'));
 await test('invalid current cannot report missing',()=>assert.equal(classify(null,{}).state,'foreign_or_invalid'));
 await test('same revision with different authenticated envelope is not current',()=>{const plain=S.decode(second,f.password,f.options.scope,f.options.storeId),other={schema:second.schema,encrypted:D.seal(plain,f.password)};assert.equal(classify(other).state,'foreign_or_invalid');});
 await test('foreign operation is refused',()=>assert.equal(classify(second,second,{scope:{...f.options.scope,operationId:'2'}}).state,'foreign_or_invalid'));
 for(const [state,snapshot,current]of [['current',second,second],['export_pending',first,second],['snapshot_ahead',second,first],['missing',null,second],['foreign_or_invalid',{},second]])await test('real scanner reports '+state+' without persistent writes',async()=>{f.write(path.join(f.options.directory,'record.json'),current);if(snapshot===null){if(fs.existsSync(f.snapshotFile))fs.unlinkSync(f.snapshotFile);}else f.write(f.snapshotFile,snapshot);const before=files(root),r=await scan();assert.equal(r.executable,false);assert.equal(r.status,state==='current'?'ok':'unavailable');if(state!=='current'){assert.equal(r.reason,'snapshot_'+state);assert.equal(r.coordinatorComplete,false);assert(!r.selected);}assert.deepEqual(files(root),before);});
 await test('present JSON null is invalid rather than missing',async()=>{f.write(f.snapshotFile,null);assert.equal((await scan()).reason,'snapshot_foreign_or_invalid');});
 await test('scanner classifies malformed JSON as invalid',async()=>{fs.writeFileSync(f.snapshotFile,'{',{mode:0o600});assert.equal((await scan()).reason,'snapshot_foreign_or_invalid');});
 fs.writeFileSync(path.join(__dirname,'results/snapshot-classifier-tests.json'),JSON.stringify({passed:checks.length,checks,platform:process.platform,node:process.version,scope:'Read-only classifier and real offline scanner on disposable stores; no export writer or execution.'},null,2)+'\n');
 console.log('Passed '+checks.length+' snapshot classifier checks.');
}finally{if(s)s.close();fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
