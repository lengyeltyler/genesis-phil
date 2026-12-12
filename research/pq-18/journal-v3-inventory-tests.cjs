'use strict';
// Filesystem mutations occur only in this fixture harness.
const assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os');
const path=require('node:path'), crypto=require('node:crypto'), Module=require('node:module');
const {execFileSync}=require('node:child_process');
const {createDisposable}=require('./journal-v3-disposable.cjs');
const {observeInventory}=require('./journal-v3-inventory.cjs');
const {bundleFixture}=require('./journal-v3-bundle-fixtures.cjs');
const {createModel}=require('./journal-v3-bundle.cjs');
const {layout}=require('./journal-v3-layout.cjs');
const checks=[],skipped=[];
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
function privateReader(target,mutate,phase='afterStat') {
  const filename=require.resolve('./journal-v3-inventory.cjs');
  const m=new Module(filename,module), original=Module.createRequire(filename);
  let watched,hit=false;
  const mock={...fs,
    openSync(file,flags) {
      assert.equal(flags & (fs.constants.O_WRONLY|fs.constants.O_RDWR|fs.constants.O_CREAT|fs.constants.O_TRUNC),0);
      assert(flags & fs.constants.O_NOFOLLOW); assert(flags & fs.constants.O_NONBLOCK);
      if (!hit && file===target && phase==='beforeOpen') { hit=true; mutate(); }
      const fd=fs.openSync(file,flags);
      if (file===target) watched=fd;
      return fd;
    },
    fstatSync(fd,options) {
      const s=fs.fstatSync(fd,options);
      if (!hit && fd===watched) { hit=true; mutate(); }
      return s;
    }
  };
  m.filename=filename;
  m.require=id=>id==='node:fs'?mock:original(id);
  m._compile(fs.readFileSync(filename,'utf8'),filename);
  return {read:m.exports.observeInventory,hit:()=>hit};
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
    } finally { fs.rmSync(handle.root,{recursive:true,force:true}); }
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
    fs.writeFileSync(file(temp),Buffer.alloc(0));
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
    fs.writeFileSync(file(temp),after); fs.chmodSync(file(temp),0o000);
    try { assert.throws(()=>fs.readFileSync(file(temp)),{code:'EACCES'}); refuse(); }
    finally { fs.chmodSync(file(temp),0o600); }
  });
  for (const [kind,mutate] of [
    ['growth',file=>fs.appendFileSync(file(current),'x')],
    ['short read',file=>fs.truncateSync(file(current),1)],
    ['identical-byte inode swap',file=>{
      const old=fs.statSync(file(current),{bigint:true});
      fs.writeFileSync(file(temp),before); fs.renameSync(file(temp),file(current));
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
    ['same bytes in a new inode',file=>{fs.writeFileSync(file(temp),before);fs.renameSync(file(temp),file(current));}],
    ['optional slot disappears',file=>fs.unlinkSync(file(snap))]
  ]) test('between enumeration and open: '+kind,({file,handle})=>{
    let completed=false;
    const reader=privateReader(file(kind==='optional slot disappears'?snap:current),()=>{
      mutate(file); completed=true;
    },'beforeOpen');
    assert.throws(()=>reader.read(handle,'1'),{message:'unavailable'});
    assert(reader.hit() && completed);
  });
  test('refusal preserves the entire fixture',({file,refuse,handle})=>{
    fs.writeFileSync(file('store/unknown'),'unexpected');
    const initial=tree(handle.root); refuse(); assert.deepEqual(tree(handle.root),initial);
  });
  fs.writeFileSync(path.join(__dirname,'results/journal-v3-inventory-tests.json'),JSON.stringify({
    passed:checks.length,checks,skipped,platform:process.platform,node:process.version,
    scope:'Disposable private fixture reads only. Injected mutations in test harness. No live locks or recovery.'
  },null,2)+'\n');
}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'phil-read-tests-'));
run(root).finally(()=>fs.rmSync(root,{recursive:true,force:true})).catch(error=>{
  console.error(error.stack); process.exitCode=1;
});
