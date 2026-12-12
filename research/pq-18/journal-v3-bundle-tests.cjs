'use strict';
// Real stage checks over disposable synthetic observations and simulated holds.
const assert=require('node:assert/strict'), crypto=require('node:crypto');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const S=require('./journal-v3-stage.cjs');
const {createModel}=require('./journal-v3-bundle.cjs');
const {bundleFixture}=require('./journal-v3-bundle-fixtures.cjs');
const checks=[];
function test(name,fn) { fn(); checks.push(name); console.log('PASS',name); }
const bytes=x=>Buffer.from(JSON.stringify(x));
const file=(name,value)=>({name,type:'regular',value});
const absent=name=>({name,type:'error',value:'ENOENT'});
const stale=reason=>({status:'stale',reason});
const roots={source:'/source',authority:'/plans',store:'/sealed'};
const marker='source/pq18-plan-authority.json', reg='source/pq18-journal-registry/1.json';
const exported='source/pq18-journal-snapshots/1.json', temp='store/record.json.staging';
const current='store/record.json', stageName='store/transaction.staging';
const locks=['source/recovery.guard','source/service.lock','store/recovery.guard','store/journal.lock'];
async function run(root) {
  const {rows,context,before,after,stage}=await bundleFixture(root);
  const {password}=context;
  function fixture() {
    const state={context:structuredClone(context),inventory:rows.map(r=>({...r,
      value:Buffer.isBuffer(r.value)?Buffer.from(r.value):r.value}))};
    const model=createModel(roots,state);
    const get=name=>state.inventory.find(r=>r.name===name);
    const change=(name,patch)=>{const row=get(name); row.value=bytes({...JSON.parse(row.value),...patch});};
    return {state,model,get,change};
  }
  const decide=h=>h.decide(h.confirmation);
  test('sorted frozen manifest binds exact contents and stage context',()=>{
    const {state,model}=fixture(), h=model.acquire(), {bundle,bundleDigest}=h.review;
    const names=state.inventory.map(r=>r.name).sort();
    assert.deepEqual(bundle.inventory.map(r=>r.name),names);
    for(const row of bundle.inventory) {
      const input=state.inventory.find(r=>r.name===row.name);
      assert(Object.isFrozen(row));
      assert.equal(row.digest,input.type==='error'?null:crypto.createHash('sha256').update(input.value).digest('hex'));
      assert.equal(row.size,input.type==='error'?0:input.value.length);
    }
    const sorted=(_,x)=>x && typeof x==='object' && !Array.isArray(x)
      ? Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])) : x;
    assert.equal(bundleDigest,crypto.createHash('sha256').update(JSON.stringify(bundle,sorted)).digest('hex'));
    assert.equal(bundle.classification,'current');
    assert.equal(h.confirmation,'REVIEW-PQ18 '+bundleDigest);
    assert(Object.isFrozen(h.review) && Object.isFrozen(bundle) && Object.isFrozen(bundle.inventory));
    assert(!JSON.stringify(h.review).includes(password));
    state.inventory.reverse();
    assert.deepEqual(decide(h),{status:'unchanged',label:'roll_forward_eligible'});
    assert.deepEqual(decide(h),stale('consumed'));
  });
  test('one hold per source even across model wrappers',()=>{
    const {state,model}=fixture(),h=model.acquire();
    assert.throws(()=>model.acquire(),/hold/);
    assert.throws(()=>createModel(roots,state).acquire(),/hold/);
    h.release();
    const next=model.acquire();
    assert.equal(next.review.bundle.generation,h.review.bundle.generation+1);
    assert.notEqual(next.review.bundleDigest,h.review.bundleDigest);
    assert.deepEqual(decide(h),stale('hold_generation'));
    assert.throws(()=>model.acquire(),/hold/);
    assert.deepEqual(next.decide(h.confirmation),stale('confirmation'));
  });
  test('missing confirmation consumes the attempt',()=>{
    const h=fixture().model.acquire();
    assert.deepEqual(h.decide(),stale('confirmation'));
    assert.deepEqual(decide(h),stale('consumed'));
  });
  test('outside review or injected observation refused',()=>{
    const {model}=fixture();
    assert.throws(()=>model.acquire({}),/hold/);
    assert.throws(()=>createModel(roots,()=>({})).acquire(),/observation/);
    const h=model.acquire();
    assert.deepEqual(h.decide(h.confirmation,h.review),stale('confirmation'));
  });
  for(const [name,alter,reason] of [
    ['unknown reserved entry',f=>{f.get(temp).name='source/pq18-future';},'inventory'],
    ['duplicate path',f=>{f.get(temp).name=current;},'inventory'],
    ['missing listing',f=>f.state.inventory.pop(),'inventory'],
    ['symlink',f=>{f.get(temp).type='symlink';},'file_type'],
    ['directory',f=>{f.get(current).type='directory';},'file_type'],
    ['required ENOENT',f=>Object.assign(f.get(reg),absent(reg)),'unavailable'],
    ['registration store mismatch',f=>f.change(reg,{storeId:'b'.repeat(64)}),'registration'],
    ['registration path mismatch',f=>f.change(reg,{directory:'/elsewhere'}),'registration'],
    ['registration operation mismatch',f=>f.change(reg,{operationId:'2'}),'registration'],
    ['authority marker mismatch',f=>f.change(marker,{sourceSessionId:'c'.repeat(64)}),'authority'],
    ['plan metadata mismatch',f=>f.change('authority/metadata.json',{storeId:'e'.repeat(64)}),'authority'],
    ['store identity mismatch',f=>f.change('store/metadata.json',{storeId:'d'.repeat(64)}),'store'],
    ['scope mismatch',f=>{f.state.context.scope.sourceSessionId='0'.repeat(64);},'source'],
    ['mixed lock owners',f=>f.change(locks[2],{pid:456}),'owner'],
    ['duplicate lock instance',f=>f.change(locks[2],{instance:'0'.repeat(32)}),'owner'],
    ['damaged stage',f=>{f.get(stageName).value[0]^=1;},'invalid_stage']
  ]) test(name+' refuses capture',()=>{
    const f=fixture(); alter(f); assert.throws(()=>f.model.acquire(),new RegExp(reason));
  });
  for(const code of ['EACCES','EISDIR','EIO',null,undefined]) test('read failure '+code+' cannot act as absence',()=>{
    const f=fixture(), h=f.model.acquire();
    f.get(temp).value=code;
    assert.deepEqual(decide(h),stale('unavailable'));
  });
  for(const [name,alter,reason] of [
    ['owner instance',f=>f.change(locks[1],{instance:'f'.repeat(32)}),'changed:'+locks[1]],
    ['registration bytes',f=>{f.get(reg).value=Buffer.concat([f.get(reg).value,Buffer.from('\n')]);},'changed:'+reg],
    ['marker bytes',f=>{f.get(marker).value=Buffer.concat([f.get(marker).value,Buffer.from('\n')]);},'changed:'+marker],
    ['temporary child',f=>Object.assign(f.get(temp),file(temp,after)),'changed:'+temp],
    ['exported snapshot',f=>{f.get(exported).value=after;},'changed:'+exported],
    ['changed registration',f=>f.change(reg,{authorityStoreId:'f'.repeat(64)}),'registration'],
    ['changed context',f=>{f.state.context.storeId='e'.repeat(64);},'registration'],
    ['changed password',f=>{f.state.context.password=crypto.randomBytes(32).toString('hex');},'invalid_stage']
  ]) test(name+' drift reports stale reason without label',()=>{
    const f=fixture(),h=f.model.acquire(); alter(f);
    const result=decide(h);
    assert.deepEqual(result,stale(reason)); assert(Object.isFrozen(result));
  });
  test('missing or ahead snapshot preserves even with a valid stage',()=>{
    for(const [row,classification] of [[absent(exported),'missing'],[file(exported,after),'snapshot_ahead']]) {
      const f=fixture(); Object.assign(f.get(exported),row);
      const h=f.model.acquire();
      assert.equal(h.review.bundle.classification,classification);
      assert.deepEqual(decide(h),{status:'unchanged',label:'foreign_preserve'});
    }
  });
  test('two-child recovery case remains installed with current export',()=>{
    const f=fixture();
    for(const name of [current,temp,exported]) Object.assign(f.get(name),file(name,after));
    assert.deepEqual(decide(f.model.acquire()),{status:'unchanged',label:'already_installed_clear_stage'});
  });
  test('strict JSON rejects exotic values, holes, cycles and getters before authentication',()=>{
    const cycle={}; cycle.self=cycle;
    let calls=0;
    const getter={get x(){ calls++; return 1; }};
    for(const value of [undefined,NaN,Infinity,-0,1n,Symbol(),()=>{},new Date(),new Map(),new Set(),
      new (class {})(),new Array(2),cycle,getter,Buffer.from('x'),String.fromCharCode(0xd800)]) {
      const f=fixture(); f.state.context.scope.binding.extra=value;
      assert.throws(()=>f.model.acquire(),/scope/);
    }
    assert.equal(calls,0);
  });
  test('strict scope remains mandatory at decision time',()=>{
    const f=fixture(),h=f.model.acquire();
    f.state.context.scope.binding.extra=new Date();
    assert.deepEqual(decide(h),stale('scope'));
  });
  test('copying a source cannot carry a confirmation across generations',()=>{
    const a=fixture().model.acquire(), b=fixture().model.acquire();
    assert.notEqual(a.confirmation,b.confirmation);
    assert.deepEqual(b.decide(a.confirmation),stale('confirmation'));
    a.release();
  });
  test('new unknown artifact on second observation refuses the decision',()=>{
    const f=fixture(),h=f.model.acquire();
    f.state.inventory.push(file('store/unknown',Buffer.alloc(0)));
    assert.deepEqual(decide(h),stale('inventory'));
  });
  test('changed stage bytes invalidate an otherwise identical diagnosis',()=>{
    const f=fixture(),h=f.model.acquire();
    f.get(stageName).value=S.build(before,after,context);
    assert.deepEqual(decide(h),stale('changed:'+stageName));
  });
  test('equal evidence after restoration remains a documented simulation limit',()=>{
    const f=fixture(),h=f.model.acquire();
    const live=f.get(current).value;
    live[0]^=1; live[0]^=1;
    assert.deepEqual(decide(h),{status:'unchanged',label:'roll_forward_eligible'});
  });
  test('fresh module instances at equal generation reject each other’s confirmation',()=>{
    const Module=require('node:module'), filename=require.resolve('./journal-v3-bundle.cjs');
    function fresh() {
      const m=new Module(filename,module);
      m.filename=filename;
      m.require=Module.createRequire(filename);
      m._compile(fs.readFileSync(filename,'utf8'),filename);
      return m.exports;
    }
    const {state}=fixture();
    const a=fresh().createModel(roots,state).acquire(), b=fresh().createModel(roots,state).acquire();
    assert.equal(a.review.bundle.generation,b.review.bundle.generation);
    assert.match(a.review.bundle.nonce,/^[0-9a-f]{32}$/);
    assert.notEqual(a.review.bundle.nonce,b.review.bundle.nonce);
    assert.notEqual(a.confirmation,b.confirmation);
    assert.deepEqual(b.decide(a.confirmation),stale('confirmation'));
    assert.deepEqual(decide(a),{status:'unchanged',label:'roll_forward_eligible'});
  });
  test('own length and byteLength accessors cannot pad or truncate a row',()=>{
    const f=fixture(), value=f.get(marker).value, size=value.length;
    let calls=0;
    Object.defineProperties(value,{length:{get(){calls++;return size+1;}},
      byteLength:{get(){calls++;return size-1;}}});
    const h=f.model.acquire();
    assert.equal(h.review.bundle.inventory.find(e=>e.name===marker).size,size);
    assert.equal(decide(h).status,'unchanged');
    assert.equal(calls,0);
  });
  test('unexpected acquire failure is sanitized and releases the hold',()=>{
    const f=fixture(), original=f.state.inventory;
    const {proxy,revoke}=Proxy.revocable([],{}); revoke();
    f.state.inventory=proxy;
    assert.throws(()=>f.model.acquire(),e=>e.message==='unavailable');
    f.state.inventory=original;
    f.model.acquire().release();
  });
  test('guarded review requires explicit release and keeps verifier outside digest',()=>{
    const {state,model}=fixture(), calls=[];
    const h=createModel(roots,state,phase=>{calls.push(phase); return true;}).acquire();
    assert.equal(decide(h).status,'unchanged');
    assert.throws(()=>model.acquire(),/hold/);
    assert.deepEqual(h.release(),{status:'released'});
    assert.deepEqual(calls,['acquire','acquired','decide','decided','release']);
    assert.deepEqual(h.release(),stale('hold_generation'));
    model.acquire().release();
  });
  for(const phase of ['acquire','acquired','decide','decided','release']) {
    test('verifyHold refusal at '+phase,()=>{
      const {state,model}=fixture();
      const guarded=createModel(roots,state,step=>{
        if(step!==phase) return true;
        if(step==='decide') throw Error('private failure');
        return false;
      });
      if(phase.startsWith('acqui')) assert.throws(()=>guarded.acquire(),/hold_lost/);
      else {
        const h=guarded.acquire(), result=decide(h);
        if(phase==='release') assert.equal(result.status,'unchanged');
        else assert.deepEqual(result,stale('hold_lost'));
        assert.deepEqual(h.release(),stale('hold_lost'));
      }
      model.acquire().release();
    });
  }
  test('nonboolean and asynchronous verifier results refuse',()=>{
    const {state}=fixture();
    for(const value of [1,{},undefined,Promise.resolve(true)])
      assert.throws(()=>createModel(roots,state,()=>value).acquire(),/hold_lost/);
  });
  test('reentrant verifier cannot consume or release during decision',()=>{
    const {state}=fixture();
    let inner;
    const h=createModel(roots,state,phase=>{
      if(phase==='decide') inner=[decide(h),h.release()];
      return true;
    }).acquire();
    assert.equal(decide(h).status,'unchanged');
    assert.deepEqual(inner,[stale('hold_generation'),stale('hold_generation')]);
    assert.equal(h.release().status,'released');
  });
  fs.writeFileSync(path.join(__dirname,'results/journal-v3-bundle-tests.json'),JSON.stringify({
    passed:checks.length,checks,platform:process.platform,node:process.version,
    scope:'Single-operation in-memory model. Simulated owners, inventory and generation. No filesystem lock or action.'
  },null,2)+'\n');
}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'phil-bundle-'));
run(root).finally(()=>fs.rmSync(root,{recursive:true,force:true})).catch(error=>{
  console.error(error.stack); process.exitCode=1;
});
