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
function verifyLock(lock,file=lock.file,moved=false) {
  try {
    check(!lock.lost);
    const s=fs.fstatSync(lock.fd,big);
    // Rename itself can change ctime. Only the private cleanup move can
    // establish a new ctime, and mtime must still match the original.
    check(matches(s,lock) && s.size===16n && s.mtimeNs===lock.mtimeNs &&
      (moved || s.ctimeNs===lock.ctimeNs));
    const bytes=Buffer.alloc(17);
    check(fs.readSync(lock.fd,bytes,0,17,0)===16 && bytes.subarray(0,16).equals(lock.nonce));
    const named=fs.lstatSync(file,big);
    check(matches(named,lock) && named.size===16n && named.ctimeNs===s.ctimeNs && named.mtimeNs===s.mtimeNs);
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
    fs.fchmodSync(fd,0o600);
    check(fs.writeSync(fd,nonce,0,16,0)===16);
    const sealed=fs.fstatSync(fd,big);
    lock.ctimeNs=sealed.ctimeNs;
    lock.mtimeNs=sealed.mtimeNs;
    verifyLock(lock);
    return lock;
  } catch(error) {
    // A partial creation can only be removed while the original inode is pinned.
    const named=fs.lstatSync(file,big);
    if(named.dev===dev && named.ino===ino && named.nlink===1n) {
      retire(file,s=>s.dev===dev && s.ino===ino && s.nlink===1n,fs.unlinkSync);
    }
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
      fs.fchmodSync(fd,0o700);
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
  } finally { state.writeEpoch++; verifyLock(state.lock); }
}

// One fixture reservation per handle. Neither the epoch nor the sibling
// identity is part of the public review. Only the reservation can end itself.
function reserveFixture(handle) {
  const epoch=stableWriteEpoch(handle), state=issued.get(handle);
  check(!state.reserved);
  const token=Symbol();
  state.reserved=token;
  function valid(candidate) {
    return candidate===handle && state.reserved===token && stableWriteEpoch(handle)===epoch;
  }
  function end() {
    check(state.reserved===token);
    state.reserved=null;
  }
  return Object.freeze({valid,end});
}

// Move into a fresh private directory before any destructive operation.
// On mismatch or failed deletion leave the moved entry for explicit inspection.
function retire(file,owns,remove) {
  const dir=fs.mkdtempSync(file+'.retire-'), moved=path.join(dir,'entry');
  try {
    fs.chmodSync(dir,0o700); // mkdtemp honors restrictive umasks on Linux.
    fs.renameSync(file,moved);
    check(owns(fs.lstatSync(moved,big),moved));
    remove(moved);
  } finally {
    try { fs.rmdirSync(dir); }
    catch(error) { if(error.code!=='ENOTEMPTY') throw error; }
  }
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
  check(state && !state.reserved && state.writeEpoch%2n===0n);
  issued.delete(handle);
  try {
    verifyLock(state.lock);
    const s=fs.lstatSync(handle.root,big), original=state.pins[0].held();
    check(s.isDirectory() && s.dev===original.dev && s.ino===original.ino);
    // Moving a directory to a new parent can require owner write permission.
    fs.fchmodSync(state.fds[0],0o700);
    retire(handle.root,entry=>entry.isDirectory() && entry.dev===original.dev &&
      entry.ino===original.ino && entry.birthtimeNs===original.birthtimeNs,moved=>{
      verifyLock(state.lock);
      restore(moved);
      fs.rmSync(moved,{recursive:true});
    });
  } catch { throw Error('unavailable'); }
  finally {
    state.lifetime.open=false;
    try {
      verifyLock(state.lock);
      retire(state.lock.file,(_,moved)=>{
        verifyLock(state.lock,moved,true);
        return true;
      },fs.unlinkSync);
    } catch { throw Error('unavailable'); }
    finally { closeAll(state.fds); }
  }
}
module.exports=Object.freeze({createDisposable,pinsFor,disposeDisposable,reserveFixture,stableWriteEpoch,withFixtureWriteSync});
