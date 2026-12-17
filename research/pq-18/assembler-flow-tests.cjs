'use strict';
// UNIT HARNESS ONLY. Private module load replaces acquisition dependencies with
// stand-ins. This exercises otherwise-unreachable ready flow, NOT real evidence.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),Module=require('node:module');
const Authority=require('./plan-authority.cjs');
const P=require('./plan-store.cjs'),F=require('./evidence-files.cjs'),E=require('./evidence-encoding.cjs'),{create}=require('./assembler-fixtures.cjs');
const {inspectEvidence}=require('./coordinator-evidence.cjs'),{collect}=require('./observe.cjs');
const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'phil-pq18-flow-')),checks=[];fs.chmodSync(root,0o700);
const clone=x=>structuredClone(x),hex=n=>n.toString(16).padStart(64,'0');
function files(dir){const names=['metadata.json','index.json',...fs.readdirSync(path.join(dir,'records')).map(n=>'records/'+n)];return Object.fromEntries(names.map(n=>[n,F.sha(fs.readFileSync(path.join(dir,n)))]));}
(async()=>{try{
 const fx=await create(root),evidence=await inspectEvidence({directory:fx.dir,password:fx.password,binding:fx.binding,signerPasswords:fx.signerPasswords,operationId:'1'});assert.equal(evidence.status,'ok');
 const observed=await collect({rpc:fx.source.rpc,trusted:{...fx.binding.trusted,enrollment:fx.binding.enrollment},signerCheckpoints:evidence.signers.map(s=>s.checkpoint),operation:evidence.selected.observation,now:'1000'});assert.equal(observed.status,'ok');
 let scan=clone(evidence),observation=clone(observed),scanCount=0,collectCount=0,sequence=0,clock=1000;
 // The real collector never returns this value. This is explicitly fake test data.
 observation.pendingRelay='clear_local';observation.relayCoverageUnavailable=false;
 const file=path.join(__dirname,'plan-assembler.cjs'),privateModule=new Module(file,module);privateModule.filename=file;privateModule.paths=module.paths;
 privateModule.require=name=>name==='./coordinator-evidence.cjs'?{inspectEvidence:async()=>{scanCount++;return clone(scan);}}:
  name==='./observe.cjs'?{collect:async()=>{collectCount++;return clone(observation);}}:require(name);
 privateModule._compile(fs.readFileSync(file,'utf8'),file);const A=privateModule.exports;
 function setup(){scan=clone(evidence);observation=clone(observed);observation.pendingRelay='clear_local';observation.relayCoverageUnavailable=false;clock=1000;const dir=path.join(root,'store-'+(++sequence));P.initialize(dir,fx.binding.sessionId);const source=path.join(root,'source-'+sequence);fs.mkdirSync(source,{mode:0o700});fs.writeFileSync(path.join(source,'metadata.json'),JSON.stringify(fx.binding),{mode:0o600});Authority.register({directory:source,binding:fx.binding,storeDirectory:dir});const options={storeDirectory:dir,directory:source,password:fx.password,binding:fx.binding,signerPasswords:fx.signerPasswords,rpc:fx.source.rpc,clock:()=>clock};return {dir,options,a:A.open(options)};}
 const consume=(a,id)=>a.consume({operationId:'1',planId:id,confirmation:'CONSUME-NO-EXECUTION '+id});
 async function test(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
 await test('stand-in ready flow derives action and records one no-execution attempt',async()=>{const {dir,a}=setup();try{const p=await a.prepare({operationId:'1'});assert.equal(p.status,'prepared');const beforeScan=scanCount,beforeCollect=collectCount,r=await consume(a,p.planId);assert.equal(scanCount-beforeScan,2);assert.equal(collectCount-beforeCollect,1);assert.equal(r.outcome,'consumed_without_execution');assert.equal(r.executable,false);const saved=JSON.parse(fs.readFileSync(path.join(dir,'records/1.json')));assert.equal(saved.plan.action,'review_exact_retry');assert.equal(saved.plan.context.digest,fx.op.digest);assert.equal(saved.attempts.length,1);assert.equal((await consume(a,p.planId)).status,'blocked');}finally{a.close();}});
 const changes=[
  ['evidence fingerprint',()=>scan.snapshotFingerprint=hex(900)],
  ['signer revision',()=>scan.signers[0].revision='4'],
  ['journal fingerprint',()=>scan.selected.journalFingerprint=hex(901)],
  ['original transaction',()=>scan.selected.observation.hash='0x'+hex(902)],
  ['head hash',()=>observation.head.hash='0x'+hex(903)],
  ['signer checkpoint',()=>scan.signers[0].checkpoint.hash='0x'+hex(904)]
 ];
 for(const [name,change]of changes)await test('fresh '+name+' refuses old plan consumption',async()=>{const {dir,a}=setup();try{const p=await a.prepare({operationId:'1'}),before=files(dir);change();const r=await consume(a,p.planId);assert.equal(r.status,'blocked');assert.deepEqual(files(dir),before);}finally{a.close();}});
 await test('changed decision action refuses even with identical derived context',async()=>{const {dir,a}=setup();try{const p=await a.prepare({operationId:'1'}),before=files(dir);observation.state.relayNonce='5';const r=await consume(a,p.planId);assert.equal(r.status,'blocked');assert.deepEqual(files(dir),before);}finally{a.close();}});
 await test('new blocked decision cannot consume a previously ready plan',async()=>{const {dir,a}=setup();try{const p=await a.prepare({operationId:'1'}),before=files(dir);observation.pendingRelay='unknown';const r=await consume(a,p.planId);assert.equal(r.decision.reason,'relay_coverage_unavailable');assert.deepEqual(files(dir),before);}finally{a.close();}});
 await test('expired retry window is re-evaluated at consumption',async()=>{const {dir,a}=setup();try{const p=await a.prepare({operationId:'1'}),before=files(dir);clock=1071;const r=await consume(a,p.planId);assert.equal(r.decision.reason,'insufficient_retry_window');assert.deepEqual(files(dir),before);}finally{a.close();}});
 await test('renewed assembler refuses plans issued by previous instance',async()=>{const x=setup();try{const p=await x.a.prepare({operationId:'1'});x.a.close();x.a=A.open(x.options);const before=files(x.dir);assert.equal((await consume(x.a,p.planId)).status,'blocked');assert.deepEqual(files(x.dir),before);}finally{x.a.close();}});
 await test('direct generic-store ready plan is not assembler-issued authority',async()=>{const x=setup();let id;try{const assessment=await x.a.inspect({operationId:'1'});x.a.close();const raw=P.open(x.dir);try{id=raw.prepare({action:'review_exact_retry',context:assessment.context,now:1000}).plan.id;}finally{raw.close();}x.a=A.open(x.options);const before=files(x.dir);assert.equal((await consume(x.a,id)).status,'blocked');assert.deepEqual(files(x.dir),before);}finally{x.a.close();}});
 await test('wrong confirmation preserves plan and correct confirmation remains usable',async()=>{const {dir,a}=setup();try{const p=await a.prepare({operationId:'1'}),before=files(dir);assert.equal((await a.consume({operationId:'1',planId:p.planId,confirmation:'wrong'})).status,'blocked');assert.deepEqual(files(dir),before);assert.equal((await consume(a,p.planId)).outcome,'consumed_without_execution');}finally{a.close();}});
 await test('replacement through assembler preserves earlier full attempt',async()=>{const {dir,a}=setup();try{const p=await a.prepare({operationId:'1'});await consume(a,p.planId);const first=JSON.parse(fs.readFileSync(path.join(dir,'records/1.json'))).attempts[0];const next=await a.prepare({operationId:'1',replacePlanId:p.planId});assert.equal(next.status,'prepared');await consume(a,next.planId);const history=JSON.parse(fs.readFileSync(path.join(dir,'records/1.json'))).attempts;assert.equal(history.length,2);assert.deepEqual(history[0],first);}finally{a.close();}});
 fs.writeFileSync(path.join(__dirname,'results/assembler-flow-tests.json'),JSON.stringify({passed:checks.length,checks,platform:process.platform,node:process.version,scope:'Test-only private module with replaced acquisition dependencies; synthetic clear pending state. Tests orchestration and real plan persistence, not real-world readiness or provider/evidence validation.'},null,2)+'\n');console.log('Passed '+checks.length+' stand-in flow checks.');
}finally{fs.rmSync(root,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
