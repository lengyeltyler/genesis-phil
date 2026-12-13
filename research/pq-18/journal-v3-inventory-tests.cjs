'use strict';
// Filesystem mutations occur only in this fixture harness.
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os');
const path=require('node:path'), crypto=require('node:crypto'), Module=require('node:module');
const {execFileSync}=require('node:child_process');
const {acquireFixtureReview}=require('./journal-v3-fixture-review.cjs');
const {reserveFixture,createDisposable,disposeDisposable,pinsFor,withFixtureWriteSync}=require('./journal-v3-disposable.cjs');
const {observeInventory}=require('./journal-v3-inventory.cjs');
const {bundleFixture}=require('./journal-v3-bundle-fixtures.cjs');
const {createModel}=require('./journal-v3-bundle.cjs');
const {layout}=require('./journal-v3-layout.cjs');
const checks=[],skipped=[],timingTrials=[],modeEvidence={};
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const current='store/record.json',temp='store/record.json.staging',stage='store/transaction.staging';
const snap='source/pq18-journal-snapshots/1.json',marker='source/pq18-plan-authority.json';
function tree(root) {
  const records=[];
  function visit(name) {
    const file=path.join(root,name),s=fs.lstatSync(file,{bigint:true});
    records.push([name,s.dev,s.ino,s.mode,s.size,s.mtimeNs,s.ctimeNs,
      s.isFile()?hash(fs.readFileSync(file)):null]);
    if (s.isDirectory()) for (const leaf of fs.readdirSync(file).sort()) visit(path.join(name,leaf));
  }
  visit('');
  return records;
}
// A private module load injects changes before open or after descriptor stat, without
// touching shared fs methods or exposing hooks in the adapter.
function privateReader(target,mutate,phase='afterStat',modeBit=0) {
  const filename=require.resolve('./journal-v3-inventory.cjs');
  const m=new Module(filename,module), original=Module.createRequire(filename);
  let watched,hit=false;
  // For a deterministic coarse-clock vector, mask the target's timestamps
  // after an actual same-size write. All byte reads still go to the filesystem.
  const frozen=['betweenPasses','beforeBoth','afterSecond'].includes(phase) ? fs.lstatSync(target,{bigint:true}) : null;
  let opens=0;
  const mock={...fs,
    closeSync(fd) {
      const targetClosed=fd===watched;
      if(targetClosed) watched=undefined;
      fs.closeSync(fd);
      if(targetClosed && !hit && (phase==='finalClose' || (phase==='afterSecond' && opens===2))) { hit=true; mutate(); }
    },
    lstatSync(file,options) {
      if(modeBit && file===target) {
        const s=fs.lstatSync(file,options);
        s.mode|=BigInt(modeBit);
        hit=true;
        return s;
      }
      return frozen && file===target ? frozen : fs.lstatSync(file,options);
    },
    openSync(file,flags) {
      assert.equal(flags & (fs.constants.O_WRONLY|fs.constants.O_RDWR|fs.constants.O_CREAT|fs.constants.O_TRUNC),0);
      assert(flags & fs.constants.O_NOFOLLOW); assert(flags & fs.constants.O_NONBLOCK);
      if (file===target) opens++;
      if (!hit && file===target && (phase==='beforeOpen' ||
          (phase==='betweenPasses' && opens===2) || (phase==='beforeBoth' && opens===1))) { hit=true; mutate(); }
      const fd=fs.openSync(file,flags);
      if (file===target) watched=fd;
      return fd;
    },
    fstatSync(fd,options) {
      const s=frozen && fd===watched ? frozen : fs.fstatSync(fd,options);
      if (phase==='afterStat' && !hit && fd===watched) { hit=true; mutate(); }
      return s;
    }
  };
  m.filename=filename;
  m.require=id=>id==='node:fs'?mock:original(id);
  m._compile(fs.readFileSync(filename,'utf8'),filename);
  return {read:m.exports.observeInventory,hit:()=>hit,opens:()=>opens};
}

// Observations on this temporary filesystem, never eligibility thresholds.
function measure(root) {
  const file=path.join(root,'clock-sample'), dir=path.join(root,'reuse-sample');
  const stat=p=>fs.lstatSync(p,{bigint:true});
  fs.writeFileSync(file,'a');
  let previous=stat(file), unchanged=0, min=null, fileReuse=0, dirReuse=0;
  for(let i=0;i<200;i++) {
    fs.writeFileSync(file,i%2?'a':'b');
    const now=stat(file), delta=now.ctimeNs-previous.ctimeNs;
    if(delta===0n && now.mtimeNs===previous.mtimeNs) unchanged++;
    if(delta>0n && (min===null || delta<min)) min=delta;
    previous=now;
  }
  fs.mkdirSync(dir);
  for(let i=0;i<50;i++) {
    const a=stat(file), b=stat(dir);
    fs.unlinkSync(file); fs.writeFileSync(file,'x');
    fs.rmdirSync(dir); fs.mkdirSync(dir);
    if(stat(file).ino===a.ino) fileReuse++;
    if(stat(dir).ino===b.ino) dirReuse++;
  }
  fs.unlinkSync(file); fs.rmdirSync(dir);
  return {rewrites:200,unchangedTimes:unchanged,minPositiveCtimeDeltaNs:min===null?null:String(min),
    unpinnedRecreations:50,fileReuse,dirReuse};
}

async function run(root) {
  const {roots,rows,context,before,after}=await bundleFixture(root);
  function test(name,fn) {
    const handle=createDisposable(), file=n=>path.join(handle.root,n);
    try {
      for (const r of rows) if (r.type==='regular')
        fs.writeFileSync(file(r.name),r.value,{flag:'wx',mode:0o600});
      const read=()=>observeInventory(handle,'1');
      const refuse=()=>assert.throws(read,{message:'unavailable'});
      fn({handle,file,read,refuse});
      checks.push(name); console.log('PASS',name);
    } finally { disposeDisposable(handle); assert(!fs.existsSync(handle.root)); assert(!fs.existsSync(handle.root+'.lock')); }
  }
  test('clean fixture has identical tree and exact rows and feeds model once',({handle,file})=>{
    const initial=tree(handle.root);
    const reader=privateReader(file(current),()=>{});
    const result=reader.read(handle,'1');
    assert(reader.hit());
    assert.deepEqual(result.rows,[...rows].sort((a,b)=>a.name<b.name?-1:1));
    for (const entry of result.identities) {
      const st=entry.name===temp?null:fs.statSync(file(entry.name),{bigint:true});
      assert.equal(entry.dev,st?String(st.dev):null);
      assert.equal(entry.ino,st?String(st.ino):null);
    }
    // Only a bridge test. The model rechecks these in-memory rows, never disk.
    const session=createModel(roots,{context,inventory:result.rows}).acquire();
    assert.deepEqual(session.decide(session.confirmation),{status:'unchanged',label:'roll_forward_eligible'});
    assert.deepEqual(tree(handle.root),initial);
  });
  test('mutating returned bytes cannot change a subsequent read',({read})=>{
    const row=()=>read().rows.find(r=>r.name===current);
    row().value.fill(0); assert.deepEqual(row().value,before);
  });
  test('only harness-issued roots and canonical operations',({handle})=>{
    for (const bad of [handle.root,{root:handle.root},null])
      assert.throws(()=>observeInventory(bad,'1'),/unavailable/);
    for(const op of ['../1','01','2',1]) assert.throws(()=>observeInventory(handle,op),/unavailable/);
  });
  test('all three optional ENOENT rows require confirmed absence',({file,read})=>{
    fs.unlinkSync(file(current)); fs.unlinkSync(file(snap));
    assert.deepEqual(read().rows.filter(r=>r.type==='error').map(r=>r.name),[snap,current,temp].sort());
  });
  test('empty regular temp stays distinct from absence',({file,read})=>{
    fs.writeFileSync(file(temp),Buffer.alloc(0),{mode:0o600});
    assert.deepEqual(read().rows.find(r=>r.name===temp),{name:temp,type:'regular',value:Buffer.alloc(0)});
  });
  const {limits,optional}=layout('1');
  for(const name of limits.keys()) if(!optional.has(name)) test('missing required '+name,({file,refuse})=>{
    fs.unlinkSync(file(name)); refuse();
  });
  for(const dir of ['','source','authority','store','source/pq18-journal-registry','source/pq18-journal-snapshots']) {
    test('extra entry under '+(dir||'fixture root'),({file,refuse})=>{
      fs.writeFileSync(file(path.join(dir,'pq18-unknown.tmp')),'x'); refuse();
    });
  }
  test('symlink to an otherwise allowed file',({file,refuse})=>{
    fs.symlinkSync(file(current),file(temp)); refuse();
  });
  test('dangling symlink never means absent',({file,refuse})=>{
    fs.symlinkSync('missing',file(temp)); refuse();
  });
  test('hard link refused',({file,refuse})=>{
    fs.linkSync(file(current),file(temp)); refuse();
  });
  test('directory in optional slot',({file,refuse})=>{
    fs.mkdirSync(file(temp)); refuse();
  });
  test('FIFO in optional slot',({file,refuse})=>{
    execFileSync('/usr/bin/mkfifo',[file(temp)]); refuse();
  });
  test('symlink in namespace path',({file,refuse})=>{
    fs.rmSync(file('store'),{recursive:true}); fs.symlinkSync('authority',file('store')); refuse();
  });
  test('recreated namespace with identical files fails original inode pin',({file,refuse})=>{
    fs.renameSync(file('store'),file('old'));
    fs.cpSync(file('old'),file('store'),{recursive:true});
    fs.rmSync(file('old'),{recursive:true}); refuse();
  });
  for(const name of [marker,current,stage]) test('exact bound then one byte over '+name,({file,read,refuse})=>{
    fs.truncateSync(file(name),limits.get(name));
    assert.equal(read().rows.find(r=>r.name===name).value.length,limits.get(name));
    fs.appendFileSync(file(name),'x'); refuse();
  });
  if(process.getuid()===0) skipped.push('chmod 000 needs non-root');
  else test('EACCES on optional temp is unavailable',({file,refuse})=>{
    fs.writeFileSync(file(temp),after,{mode:0o600}); fs.chmodSync(file(temp),0o000);
    try { assert.throws(()=>fs.readFileSync(file(temp)),{code:'EACCES'}); refuse(); }
    finally { fs.chmodSync(file(temp),0o600); }
  });
  for (const [kind,mutate] of [
    ['growth',file=>fs.appendFileSync(file(current),'x')],
    ['short read',file=>fs.truncateSync(file(current),1)],
    ['identical-byte inode swap',file=>{
      const old=fs.statSync(file(current),{bigint:true});
      fs.writeFileSync(file(temp),before,{mode:0o600}); fs.renameSync(file(temp),file(current));
      assert.notEqual(fs.statSync(file(current),{bigint:true}).ino,old.ino);
    }],
    ['new unexpected entry',file=>fs.writeFileSync(file('authority/extra'),'x')],
    ['late optional file',file=>fs.writeFileSync(file(temp),after)],
    ['replacement after prior slot was read',file=>fs.appendFileSync(file(marker),'x')]
  ]) test('post-fstat '+kind,({file,handle})=>{
    let completed=false;
    const reader=privateReader(file(current),()=>{mutate(file); completed=true;});
    assert.throws(()=>reader.read(handle,'1'),{message:'unavailable'});
    assert(reader.hit() && completed);
  });
  for (const [kind,mutate] of [
    ['symlink',file=>{fs.unlinkSync(file(current));fs.symlinkSync(file(snap),file(current));}],
    ['FIFO',file=>{fs.unlinkSync(file(current));execFileSync('/usr/bin/mkfifo',[file(current)]);}],
    ['same bytes in a new inode',file=>{fs.writeFileSync(file(temp),before,{mode:0o600});fs.renameSync(file(temp),file(current));}],
    ['optional slot disappears',file=>fs.unlinkSync(file(snap))]
  ]) test('between enumeration and open: '+kind,({file,handle})=>{
    let completed=false;
    const reader=privateReader(file(kind==='optional slot disappears'?snap:current),()=>{
      mutate(file); completed=true;
    },'beforeOpen');
    assert.throws(()=>reader.read(handle,'1'),{message:'unavailable'});
    assert(reader.hit() && completed);
  });
  for (const name of ['authority','source','store','source/pq18-journal-registry','source/pq18-journal-snapshots']) {
    test('delete first then recreate '+name,({file,refuse,handle})=>{
      const pin=pinsFor(handle).find(p=>p.name===name);
      const copy=path.join(root,'saved');
      fs.cpSync(file(name),copy,{recursive:true});
      fs.rmSync(file(name),{recursive:true});
      fs.cpSync(copy,file(name),{recursive:true});
      fs.rmSync(copy,{recursive:true});
      assert.notEqual(fs.lstatSync(file(name),{bigint:true}).ino,pin.held().ino);
      refuse();
    });
  }
  test('replacement root refused and original restored for teardown',({handle,refuse})=>{
    const moved=handle.root+'-moved';
    fs.renameSync(handle.root,moved);
    try { fs.cpSync(moved,handle.root,{recursive:true}); refuse(); }
    finally { fs.rmSync(handle.root,{recursive:true,force:true}); fs.renameSync(moved,handle.root); }
  });
  for(const mode of [0o640,0o666]) test('file mode '+mode.toString(8)+' refused',({file,refuse})=>{
    fs.chmodSync(file(marker),mode); refuse();
  });
  test('private read-only file accepted',({file,read})=>{
    fs.chmodSync(file(marker),0o400); assert.equal(read().rows.length,13);
  });
  for(const phase of ['betweenPasses','beforeBoth']) {
    test('simulated identical timestamps, same size '+phase,({handle,file})=>{
      const bytes=Buffer.from(before); bytes[0]^=1;
      const reader=privateReader(file(current),()=>fs.writeFileSync(file(current),bytes),phase);
      if(phase==='betweenPasses') assert.throws(()=>reader.read(handle,'1'),/unavailable/);
      else assert.deepEqual(reader.read(handle,'1').rows.find(r=>r.name===current).value,bytes);
      assert(reader.hit());
      assert.deepEqual(fs.readFileSync(file(current)),bytes);
    });
  }
  test('cleanup restores access after restrictive modes',({file})=>{
    fs.chmodSync(file(current),0);
    fs.chmodSync(file('store'),0);
    fs.chmodSync(file(''),0);
  });
  test('disposal revokes handle, closes pins and ignores symlink targets',({file})=>{
    const other=createDisposable(), pins=pinsFor(other);
    const original=tree(file('authority'));
    try {
      fs.symlinkSync(file('authority'),path.join(other.root,'outside'));
      assert.throws(()=>disposeDisposable({root:other.root}),/unavailable/);
    } finally { disposeDisposable(other); }
    assert.deepEqual(tree(file('authority')),original);
    assert(!fs.existsSync(other.root));
    for(const pin of pins) assert.throws(pin.held,/unavailable/);
    assert.throws(()=>observeInventory(other,'1'),/unavailable/);
    assert.throws(()=>disposeDisposable(other),/unavailable/);
  });
  test('delete and recreate root preserves replacement on disposal',({file})=>{
    const other=createDisposable(), backup=file('saved-root');
    try {
      fs.cpSync(other.root,backup,{recursive:true});
      fs.rmSync(other.root,{recursive:true});
      fs.cpSync(backup,other.root,{recursive:true});
      const initial=tree(other.root);
      assert.throws(()=>observeInventory(other,'1'),/unavailable/);
      assert.throws(()=>disposeDisposable(other),/unavailable/);
      assert.deepEqual(tree(other.root),initial);
    } finally {
      if(pinsFor(other)) disposeDisposable(other);
      fs.rmSync(other.root,{recursive:true,force:true});
    }
  });
  for(const phase of ['beforeBoth','afterSecond']) for(const wrapped of [true,false]) {
    test((wrapped?'cooperative':'direct')+' equal-metadata write '+phase,({handle,file})=>{
      const target=file(current), changed=Buffer.from(before);
      changed[0]^=1;
      let refused=0, accepted=0;
      for(let i=0;i<40;i++) {
        fs.writeFileSync(target,before);
        const write=()=>{ fs.writeFileSync(target,changed); };
        // The private reader alone counts opens. Harness writes use unhooked fs.
        const reader=privateReader(target,()=>wrapped?withFixtureWriteSync(handle,write):write(),phase);
        if(wrapped) {
          assert.throws(()=>reader.read(handle,'1'),{message:'unavailable'});
          refused++;
        } else {
          const row=reader.read(handle,'1').rows.find(r=>r.name===current);
          assert.deepEqual(row.value,phase==='beforeBoth'?changed:before);
          accepted++;
        }
        assert(reader.hit());
        assert.equal(reader.opens(),2);
        assert.deepEqual(fs.readFileSync(target),changed);
      }
      timingTrials.push({phase,wrapped,refused,accepted,metadata:'simulated equal'});
    });
  }
  test('failed and restoring writes invalidate an overlapping scan',({handle,file,read})=>{
    for(const fail of [false,true]) {
      let finished=false;
      const reader=privateReader(file(current),()=>{
        const attempt=()=>withFixtureWriteSync(handle,()=>{
          fs.writeFileSync(file(current),before);
          if(fail) throw Error('fixture failure');
        });
        if(fail) assert.throws(attempt,/fixture failure/);
        else attempt();
        finished=true;
      },'afterSecond');
      assert.throws(()=>reader.read(handle,'1'),/unavailable/);
      assert(finished);
      assert.equal(read().rows.length,13);
    }
  });
  test('busy handle refuses nested reads, writes and disposal then recovers',({handle,refuse,read})=>{
    withFixtureWriteSync(handle,()=>{
      refuse();
      assert.throws(()=>withFixtureWriteSync(handle,()=>{}),/unavailable/);
      assert.throws(()=>disposeDisposable(handle),/unavailable/);
    });
    assert.deepEqual(Object.keys(read()),['rows','identities']);
  });
  test('writes on a distinct handle do not invalidate this scan',({handle,file})=>{
    const other=createDisposable();
    try {
      const reader=privateReader(file(current),()=>withFixtureWriteSync(other,()=>{
        fs.writeFileSync(path.join(other.root,'other'),'x');
      }),'afterSecond');
      assert.equal(reader.read(handle,'1').rows.length,13);
      assert(reader.hit());
    } finally { disposeDisposable(other); }
  });
  test('missing root disposal hides the path and revokes access',()=>{
    const other=createDisposable(), moved=other.root+'-moved', pins=pinsFor(other);
    fs.renameSync(other.root,moved);
    try {
      assert.throws(()=>disposeDisposable(other),{message:'unavailable'});
      for(const pin of pins) assert.throws(pin.held,/unavailable/);
      assert.throws(()=>withFixtureWriteSync(other,()=>assert.fail()),/unavailable/);
      assert.throws(()=>observeInventory(other,'1'),/unavailable/);
    } finally { fs.rmSync(moved,{recursive:true}); }
  });
  for(const bit of [0o4000,0o2000,0o1000]) test('refuse special bit '+bit.toString(8),({file,refuse,handle})=>{
    fs.chmodSync(file(marker),bit|0o600);
    if(fs.statSync(file(marker)).mode & bit) {
      modeEvidence[bit.toString(8)]='filesystem';
      refuse();
    } else {
      const reader=privateReader(file(marker),()=>{},'mode',bit);
      assert.throws(()=>reader.read(handle,'1'),{message:'unavailable'});
      assert(reader.hit());
      assert.equal(reader.opens(),0);
      modeEvidence[bit.toString(8)]='simulated lstat (filesystem cleared bit)';
    }
  });
  test('sibling lock is private and excludes a second process',({handle,read})=>{
    const lock=handle.root+'.lock', bytes=fs.readFileSync(lock);
    assert.equal(bytes.length,16);
    assert.equal(fs.lstatSync(lock).mode & 0o7777,0o600);
    const result=execFileSync(process.execPath,['-e',`
      try { require('fs').openSync(process.argv[1],'wx+',0o600); }
      catch(e) { process.stdout.write(e.code); }
    `,lock],{encoding:'utf8'});
    assert.equal(result,'EEXIST');
    assert.deepEqual(Object.keys(read()),['rows','identities']);
    assert.deepEqual(fs.readFileSync(lock),bytes);
  });
  test('exited holder leaves a stale sibling until explicit test cleanup',()=>{
    const dir=fs.mkdtempSync(path.join(root,'exit-'));
    try {
      const child=require('node:child_process').spawnSync(process.execPath,['-e',`
        require(process.argv[1]).createDisposable();
        process.exit(23);
      `,require.resolve('./journal-v3-disposable.cjs')],{
        env:{...process.env,TMPDIR:dir,TMP:dir,TEMP:dir}
      });
      assert.equal(child.status,23);
      const names=fs.readdirSync(dir);
      assert.equal(names.length,2);
      const lock=path.join(dir,names.find(n=>n.endsWith('.lock')));
      assert.equal(fs.statSync(lock).size,16);
      assert.throws(()=>fs.openSync(lock,'wx+',0o600),{code:'EEXIST'});
      assert(fs.existsSync(lock));
    } finally { fs.rmSync(dir,{recursive:true,force:true}); }
  });
  for(const kind of ['deleted','replaced with same nonce','reacquired','nonce changed','extra link','wrong mode']) {
    test('lock loss at final descriptor close: '+kind,()=>{
      const h=createDisposable(), lock=h.root+'.lock', alias=lock+'.alias';
      try {
        for(const r of rows) if(r.type==='regular')
          fs.writeFileSync(path.join(h.root,r.name),r.value,{flag:'wx',mode:0o600});
        const original=fs.readFileSync(lock), initial=tree(h.root);
        const changed=crypto.randomBytes(16);
        let completed=false;
        const reader=privateReader(h.root,()=>{
          if(kind==='nonce changed') fs.writeFileSync(lock,changed);
          else if(kind==='extra link') fs.linkSync(lock,alias);
          else if(kind==='wrong mode') fs.chmodSync(lock,0o644);
          else {
            fs.unlinkSync(lock);
            if(kind!=='deleted') fs.writeFileSync(lock,kind==='reacquired'?changed:original,{flag:'wx',mode:0o600});
          }
          completed=true;
        },'finalClose');
        assert.throws(()=>reader.read(h,'1'),{message:'unavailable'});
        assert(completed);
        if(kind==='nonce changed') fs.writeFileSync(lock,original);
        assert.throws(()=>observeInventory(h,'1'),/unavailable/);
        assert.throws(()=>withFixtureWriteSync(h,()=>assert.fail()),/unavailable/);
        assert.throws(()=>disposeDisposable(h),/unavailable/);
        assert.equal(pinsFor(h),undefined);
        assert.deepEqual(tree(h.root),initial);
        if(kind==='deleted') assert(!fs.existsSync(lock));
        else assert.deepEqual(fs.readFileSync(lock),kind==='reacquired'?changed:original);
      } finally {
        if(pinsFor(h)) { try { disposeDisposable(h); } catch {} }
        for(const file of [lock,alias]) fs.rmSync(file,{force:true});
        fs.rmSync(h.root,{recursive:true,force:true});
      }
    });
  }
  test('missing lock refuses before the first file open',()=>{
    const h=createDisposable();
    try {
      fs.unlinkSync(h.root+'.lock');
      const reader=privateReader(h.root,()=>{},'beforeOpen');
      assert.throws(()=>reader.read(h,'1'),/unavailable/);
      assert.equal(reader.opens(),0);
      assert.throws(()=>disposeDisposable(h),/unavailable/);
    } finally { fs.rmSync(h.root,{recursive:true,force:true}); }
  });
  // Private harness instances put all injected leftovers under one test-owned
  // parent. Never search a shared temp directory for failed cleanup artifacts.
  function isolated(name,fn,overrides={}) {
    const parent=fs.mkdtempSync(path.join(root,'isolated-'));
    const filename=require.resolve('./journal-v3-disposable.cjs');
    const m=new Module(filename,module), original=Module.createRequire(filename);
    const mock={...fs,...overrides};
    m.filename=filename;
    m.require=id=>id==='node:fs'?mock:id==='node:os'?{tmpdir:()=>parent}:original(id);
    m._compile(fs.readFileSync(filename,'utf8'),filename);
    const d=m.exports,h=d.createDisposable();
    try {
      fn(d,h,parent);
      checks.push(name); console.log('PASS',name);
    } finally {
      if(d.pinsFor(h)) { try { d.disposeDisposable(h); } catch {} }
      fs.rmSync(parent,{recursive:true,force:true});
    }
  }
  const restoreSamples={};
  for (const kind of ['nonce','link','chmod','rename','truncate','timestamp']) {
    isolated('lock time evidence after '+kind,(d,h)=>{
      const file=h.root+'.lock', alt=file+'.other', bytes=fs.readFileSync(file);
      const stat=()=>fs.lstatSync(file,{bigint:true}), start=stat();
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,12);
      if(kind==='nonce') {
        fs.writeFileSync(file,crypto.randomBytes(16)); fs.writeFileSync(file,bytes);
      } else if(kind==='link') {
        fs.linkSync(file,alt); fs.unlinkSync(alt);
      } else if(kind==='chmod') {
        fs.chmodSync(file,0o644); fs.chmodSync(file,0o600);
      } else if(kind==='rename') {
        fs.renameSync(file,alt); fs.renameSync(alt,file);
      } else if(kind==='truncate') {
        fs.truncateSync(file,0); fs.writeFileSync(file,bytes);
      } else fs.utimesSync(file,1,1);
      assert.deepEqual(fs.readFileSync(file),bytes);
      const end=stat(), changed=start.ctimeNs!==end.ctimeNs || start.mtimeNs!==end.mtimeNs;
      restoreSamples[kind]=changed?'timestamp drift refused':'unchanged timestamps undetected';
      if(kind==='timestamp') assert(changed);
      if(changed) {
        assert.throws(()=>d.stableWriteEpoch(h),/unavailable/);
        assert.throws(()=>d.disposeDisposable(h),/unavailable/);
        assert(fs.existsSync(file));
      } else assert.equal(d.stableWriteEpoch(h),0n);
    });
  }
  isolated('write wrapper checks ownership on exit',(d,h)=>{
    assert.throws(()=>d.withFixtureWriteSync(h,()=>fs.unlinkSync(h.root+'.lock')),/unavailable/);
    assert.throws(()=>d.disposeDisposable(h),/unavailable/);
  });
  for(const target of ['tree','lock']) for(const swap of [false,true]) {
    let victim, retained, foreign;
    const mock={
      renameSync(from,to) {
        if(from===victim) {
          retained=to;
          if(swap) {
            fs.renameSync(from,from+'.original');
            if(target==='tree') fs.mkdirSync(from);
            else fs.writeFileSync(from,'foreign');
            foreign=fs.lstatSync(from,{bigint:true}).ino;
          }
        }
        fs.renameSync(from,to);
      },
      rmSync(file,opts) {
        if(!swap && file===retained) throw Error('injected removal error');
        fs.rmSync(file,opts);
      },
      unlinkSync(file) {
        if(!swap && file===retained) throw Error('injected unlink error');
        fs.unlinkSync(file);
      }
    };
    isolated((swap?'preserve swapped ':'failed deletion preserves ')+target,(d,h)=>{
      victim=target==='tree'?h.root:h.root+'.lock';
      const initial=fs.lstatSync(victim,{bigint:true}).ino;
      assert.throws(()=>d.disposeDisposable(h),{message:'unavailable'});
      assert.equal(d.pinsFor(h),undefined);
      assert.equal(fs.lstatSync(retained,{bigint:true}).ino,swap?foreign:initial);
      if(swap) assert.equal(fs.lstatSync(victim+'.original',{bigint:true}).ino,initial);
      if(target==='lock' && swap) assert.equal(fs.readFileSync(retained,'utf8'),'foreign');
    },mock);
  }
  test('verified fixture review through explicit release',({handle})=>{
    const s=acquireFixtureReview(handle,roots,context);
    try {
      assert.throws(()=>disposeDisposable(handle),/unavailable/);
      assert.throws(()=>acquireFixtureReview(handle,roots,context),/unavailable/);
      assert.deepEqual(Object.keys(s.review.bundle).sort(),
        ['classification','evidence','generation','inventory','nonce','schema']);
      assert.deepEqual(s.decide(s.confirmation),{status:'unchanged',label:'roll_forward_eligible'});
      assert.throws(()=>disposeDisposable(handle),/unavailable/);
    } finally { assert.deepEqual(s.release(),{status:'released'}); }
    assert.equal(s.release().status,'stale');
  });
  test('holder exits after review acquisition with no transferable session',()=>{
    const dir=fs.mkdtempSync(path.join(root,'review-exit-'));
    try {
      const child=require('node:child_process').spawnSync(process.execPath,['-e',`
        const fs=require('node:fs'),path=require('node:path');
        const load=name=>require(path.join(process.argv[1],'journal-v3-'+name+'.cjs'));
        const tmp=fs.realpathSync(require('node:os').tmpdir());
        const scratch=fs.mkdtempSync(path.join(tmp,'scratch-'));
        load('bundle-fixtures').bundleFixture(scratch).then(({rows,context,roots})=>{
          const h=load('disposable').createDisposable();
          for(const row of rows) if(row.type==='regular')
            fs.writeFileSync(path.join(h.root,row.name),row.value,{flag:'wx',mode:0o600});
          const session=load('fixture-review').acquireFixtureReview(h,roots,context);
          if(session.review) process.exit(25);
        });
      `,__dirname],{env:{...process.env,TMPDIR:dir,TMP:dir,TEMP:dir},timeout:30000});
      assert.equal(child.status,25);
      const names=fs.readdirSync(dir).filter(x=>x.endsWith('.lock'));
      assert.equal(names.length,1);
      const lock=path.join(dir,names[0]);
      assert.throws(()=>fs.openSync(lock,'wx+',0o600),{code:'EEXIST'});
      assert.throws(()=>acquireFixtureReview({root:lock.slice(0,-5)},roots,context),/unavailable/);
    } finally { fs.rmSync(dir,{recursive:true,force:true}); }
  });
  for(const mask of [0o277,0o377]) test('create and dispose under umask '+mask.toString(8),()=>{
    const previous=process.umask(mask);
    try {
      const h=createDisposable();
      try { assert.equal(fs.statSync(h.root+'.lock').mode & 0o7777,0o600); }
      finally { disposeDisposable(h); }
      assert(!fs.existsSync(h.root));
      assert(!fs.existsSync(h.root+'.lock'));
      assert(!fs.readdirSync(path.dirname(h.root)).some(n=>n.startsWith(path.basename(h.root)+'.') && n.includes('.retire-')));
    } finally { process.umask(previous); }
  });
  test('wrong fixture and ended reservation refuse',({handle})=>{
    const other=createDisposable(), hold=reserveFixture(handle);
    try {
      assert.equal(hold.valid(other),false);
      assert.equal(hold.valid(handle),true);
    } finally { hold.end(); disposeDisposable(other); }
    assert.equal(hold.valid(handle),false);
  });
  for(const change of ['epoch','direct','inode','release']) {
    test('hold lost on '+change,({handle,file})=>{
      const s=acquireFixtureReview(handle,roots,context);
      try {
        if(change==='release') assert.equal(s.decide(s.confirmation).status,'unchanged');
        if(change==='direct') fs.writeFileSync(file(current),after);
        else if(change==='inode') {
          fs.writeFileSync(file(temp),before,{mode:0o600}); fs.renameSync(file(temp),file(current));
        } else withFixtureWriteSync(handle,()=>fs.writeFileSync(file(current),before));
        if(change!=='release') assert.deepEqual(s.decide(s.confirmation),{status:'stale',reason:'hold_lost'});
      } finally { assert.deepEqual(s.release(),{status:'stale',reason:'hold_lost'}); }
    });
  }
  for(const phase of ['decision','release']) {
    test('sibling reacquired before '+phase,()=>{
      const h=createDisposable(), file=h.root+'.lock';
      try {
        for(const r of rows) if(r.type==='regular')
          fs.writeFileSync(path.join(h.root,r.name),r.value,{flag:'wx',mode:0o600});
        const s=acquireFixtureReview(h,roots,context);
        try {
          if(phase==='release') assert.equal(s.decide(s.confirmation).status,'unchanged');
          fs.unlinkSync(file); fs.writeFileSync(file,crypto.randomBytes(16),{flag:'wx',mode:0o600});
          if(phase==='decision') assert.deepEqual(s.decide('wrong'),{status:'stale',reason:'hold_lost'});
        } finally { assert.deepEqual(s.release(),{status:'stale',reason:'hold_lost'}); }
        assert.throws(()=>disposeDisposable(h),/unavailable/);
      } finally {
        if(pinsFor(h)) { try { disposeDisposable(h); } catch {} }
        fs.rmSync(file,{force:true}); fs.rmSync(h.root,{recursive:true,force:true});
      }
    });
  }
  test('direct write restored between reviews remains invisible',({handle,file})=>{
    const s=acquireFixtureReview(handle,roots,context);
    try {
      fs.writeFileSync(file(current),after); fs.writeFileSync(file(current),before);
      assert.equal(s.decide(s.confirmation).status,'unchanged');
    } finally { assert.equal(s.release().status,'released'); }
  });
  test('failed acquisition frees reservation',({handle,file})=>{
    fs.unlinkSync(file(stage));
    assert.throws(()=>acquireFixtureReview(handle,roots,context),/unavailable/);
    reserveFixture(handle).end();
  });
  for(const value of [1,Promise.resolve()]) test('return contract cannot undo '+typeof value+' callback effects',({handle,file,read})=>{
    assert.throws(()=>withFixtureWriteSync(handle,()=>{
      fs.writeFileSync(file(current),after);
      return value;
    }),/unavailable/);
    assert.deepEqual(read().rows.find(r=>r.name===current).value,after);
  });
  {
    const h=createDisposable(), name='deferred microtask writes after the wrapper returns';
    try {
      for(const r of rows) if(r.type==='regular')
        fs.writeFileSync(path.join(h.root,r.name),r.value,{flag:'wx',mode:0o600});
      let deferred;
      withFixtureWriteSync(h,()=>{
        deferred=Promise.resolve().then(()=>fs.writeFileSync(path.join(h.root,current),after));
      });
      const observed=()=>observeInventory(h,'1').rows.find(r=>r.name===current).value;
      assert.deepEqual(observed(),before);
      await deferred;
      assert.deepEqual(observed(),after);
      checks.push(name); console.log('PASS',name);
    } finally { disposeDisposable(h); }
  }
  test('wrong-handle callback can leave stale bytes despite sibling lock',({handle,file})=>{
    const other=createDisposable(), changed=Buffer.from(before);
    changed[0]^=1;
    try {
      const reader=privateReader(file(current),()=>withFixtureWriteSync(other,()=>{
        fs.writeFileSync(file(current),changed);
      }),'afterSecond');
      assert.deepEqual(reader.read(handle,'1').rows.find(r=>r.name===current).value,before);
      assert.deepEqual(fs.readFileSync(file(current)),changed);
    } finally { disposeDisposable(other); }
  });
  test('direct child writer ignores sibling lock after final close',({handle,file})=>{
    const reader=privateReader(handle.root,()=>execFileSync(process.execPath,['-e',
      "require('fs').writeFileSync(process.argv[1],'changed')",file(current)]),'finalClose');
    assert.deepEqual(reader.read(handle,'1').rows.find(r=>r.name===current).value,before);
    assert.equal(fs.readFileSync(file(current),'utf8'),'changed');
  });
  test('refusal preserves the entire fixture',({file,refuse,handle})=>{
    fs.writeFileSync(file('store/unknown'),'unexpected');
    const initial=tree(handle.root); refuse(); assert.deepEqual(tree(handle.root),initial);
  });
  fs.writeFileSync(path.join(__dirname,'results/journal-v3-inventory-tests.json'),JSON.stringify({
    passed:checks.length,checks,skipped,restoreSamples,timingTrials,modeEvidence,measurements:measure(root),platform:process.platform,node:process.version,
    scope:'Disposable private fixture reads only. Injected mutations in test harness. No live locks or recovery.'
  },null,2)+'\n');
}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'phil-read-tests-'));
run(root).finally(()=>fs.rmSync(root,{recursive:true,force:true})).catch(error=>{
  console.error(error.stack); process.exitCode=1;
});
