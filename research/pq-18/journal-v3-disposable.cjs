'use strict';
// Test harness only. Keep creation descriptors private until explicit disposal.
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const issued=new WeakMap(), big={bigint:true};
const namespaces=['','source','authority','store','source/pq18-journal-registry',
  'source/pq18-journal-snapshots'];
const {O_RDONLY,O_DIRECTORY,O_NOFOLLOW,O_NONBLOCK}=fs.constants;
function check(ok) { if (!ok) throw Error('unavailable'); }
function closeAll(fds) {
  let failed=false;
  for (const fd of fds.reverse()) {
    try { fs.closeSync(fd); } catch { failed=true; }
  }
  check(!failed);
}
function createDisposable() {
  check([O_DIRECTORY,O_NOFOLLOW,O_NONBLOCK].every(flag=>Number.isInteger(flag) && flag!==0));
  const root=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'phil-inventory-'));
  const fds=[];
  const lifetime={open:true};
  try {
    const pins=namespaces.map(name=>{
      const directory=path.join(root,name);
      if (name) fs.mkdirSync(directory,{mode:0o700});
      const fd=fs.openSync(directory,O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_NONBLOCK);
      fds.push(fd);
      const held=()=>{ check(lifetime.open); return fs.fstatSync(fd,big); };
      const {dev,ino,birthtimeNs}=held();
      const s=fs.lstatSync(directory,big);
      check(s.isDirectory() && s.dev===dev && s.ino===ino);
      return Object.freeze({name,directory,dev,ino,birthtimeNs,held});
    });
    const handle=Object.freeze({root});
    issued.set(handle,{pins:Object.freeze(pins),fds,lifetime,generation:0n});
    return handle;
  } catch(error) {
    try { fs.rmSync(root,{recursive:true,force:true}); }
    finally { closeAll(fds); }
    throw error;
  }
}
function pinsFor(handle) { return issued.get(handle)?.pins; }

// Cooperative test instrumentation only. Odd means a synchronous write is
// in progress. Even a failed or byte-restoring attempt invalidates a scan.
function stableGeneration(handle) {
  const state=issued.get(handle);
  check(state && state.generation%2n===0n);
  return state.generation;
}
function withFixtureWriteSync(handle,write) {
  const state=issued.get(handle);
  stableGeneration(handle);
  check(typeof write==='function');
  state.generation++;
  try {
    // Contract: synchronous harness writes only, no deferred work.
    check(write()===undefined);
  } finally { state.generation++; }
}

// Only restore directory access. Never chmod a symlink or a linked regular file.
function restore(directory) {
  fs.chmodSync(directory,0o700);
  for (const leaf of fs.readdirSync(directory)) {
    const child=path.join(directory,leaf);
    if (fs.lstatSync(child).isDirectory()) restore(child);
  }
}
function disposeDisposable(handle) {
  const state=issued.get(handle);
  stableGeneration(handle);
  issued.delete(handle);
  try {
    const s=fs.lstatSync(handle.root,big), original=state.pins[0].held();
    check(s.isDirectory() && s.dev===original.dev && s.ino===original.ino);
    restore(handle.root);
    fs.rmSync(handle.root,{recursive:true});
  } catch { throw Error('unavailable'); }
  finally { state.lifetime.open=false; closeAll(state.fds); }
}
module.exports=Object.freeze({createDisposable,pinsFor,disposeDisposable,stableGeneration,withFixtureWriteSync});
