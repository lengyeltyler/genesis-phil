'use strict';
// Test harness only. Keep creation descriptors private until explicit disposal.
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {randomBytes}=require('node:crypto');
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
// Sibling sentinel for cooperative fixtures only. Never open an existing file
// for writing, steal a stale lock, or return the descriptor or nonce.
function matches(s,lock) {
  return s.isFile() && s.dev===lock.dev && s.ino===lock.ino &&
    s.birthtimeNs===lock.birthtimeNs && s.nlink===1n &&
    s.uid===BigInt(process.getuid()) && (s.mode & 0o7777n)===0o600n;
}
function verifyLock(lock) {
  try {
    check(!lock.lost);
    const s=fs.fstatSync(lock.fd,big);
    check(matches(s,lock) && s.size===16n);
    const bytes=Buffer.alloc(17);
    check(fs.readSync(lock.fd,bytes,0,17,0)===16 && bytes.subarray(0,16).equals(lock.nonce));
    const named=fs.lstatSync(lock.file,big);
    check(matches(named,lock) && named.size===16n);
  } catch {
    lock.lost=true;
    throw Error('unavailable');
  }
}
function claim(root,fds) {
  const file=root+'.lock', nonce=randomBytes(16);
  const {O_RDWR,O_CREAT,O_EXCL}=fs.constants;
  const fd=fs.openSync(file,O_RDWR|O_CREAT|O_EXCL|O_NOFOLLOW|O_NONBLOCK,0o600);
  fds.push(fd);
  const {dev,ino,birthtimeNs}=fs.fstatSync(fd,big);
  const lock={fd,file,nonce,dev,ino,birthtimeNs,lost:false};
  try {
    check(fs.writeSync(fd,nonce,0,16,0)===16);
    verifyLock(lock);
    return lock;
  } catch(error) {
    // A partial creation can only be removed while the original inode is pinned.
    const named=fs.lstatSync(file,big);
    if(named.dev===dev && named.ino===ino && named.nlink===1n) fs.unlinkSync(file);
    throw error;
  }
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
    const lock=claim(root,fds);
    issued.set(handle,{pins:Object.freeze(pins),fds,lifetime,lock,writeEpoch:0n});
    return handle;
  } catch(error) {
    try { fs.rmSync(root,{recursive:true,force:true}); }
    finally { closeAll(fds); }
    throw Error('unavailable');
  }
}
function pinsFor(handle) { return issued.get(handle)?.pins; }

// Cooperative test instrumentation only. Odd means a synchronous write is
// in progress. Even a failed or byte-restoring attempt invalidates a scan.
function stableWriteEpoch(handle) {
  const state=issued.get(handle);
  check(state && state.writeEpoch%2n===0n);
  verifyLock(state.lock);
  return state.writeEpoch;
}
function withFixtureWriteSync(handle,write) {
  const state=issued.get(handle);
  stableWriteEpoch(handle);
  check(typeof write==='function');
  state.writeEpoch++;
  try {
    // Contract: synchronous harness writes only, no deferred work.
    check(write()===undefined);
  } finally { state.writeEpoch++; }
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
  check(state && state.writeEpoch%2n===0n);
  issued.delete(handle);
  try {
    verifyLock(state.lock);
    const s=fs.lstatSync(handle.root,big), original=state.pins[0].held();
    check(s.isDirectory() && s.dev===original.dev && s.ino===original.ino);
    restore(handle.root);
    fs.rmSync(handle.root,{recursive:true});
  } catch { throw Error('unavailable'); }
  finally {
    state.lifetime.open=false;
    try {
      verifyLock(state.lock);
      fs.unlinkSync(state.lock.file);
    } catch { throw Error('unavailable'); }
    finally { closeAll(state.fds); }
  }
}
module.exports=Object.freeze({createDisposable,pinsFor,disposeDisposable,stableWriteEpoch,withFixtureWriteSync});
