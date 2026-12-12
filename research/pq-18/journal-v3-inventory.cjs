'use strict';
// Read-only, single-operation disposable fixtures only. No hold or session API.
const fs=require('node:fs'), path=require('node:path');
const {layout}=require('./journal-v3-layout.cjs');
const {pinsFor,stableWriteEpoch}=require('./journal-v3-disposable.cjs');
const {O_RDONLY,O_NOFOLLOW,O_NONBLOCK,O_DIRECTORY}=fs.constants;
const big={bigint:true};
const stat=file=>fs.lstatSync(file,big);
const opened=fd=>fs.fstatSync(fd,big);
const check=ok=>{ if (!ok) throw Error('unavailable'); };
const owner=s=>s.uid===BigInt(process.getuid());
const same=(a,b)=>['dev','ino','size','mtimeNs','ctimeNs','birthtimeNs','mode','uid','nlink'].every(k=>a[k]===b[k]);

function pinDirectory(pin,fds) {
  const {directory,dev,ino,birthtimeNs}=pin;
  const s=stat(directory);
  check(same(s,pin.held()) && (!birthtimeNs || birthtimeNs===s.birthtimeNs));
  check(s.isDirectory() && owner(s) && s.dev===dev && s.ino===ino &&
    (s.mode & 0o077n)===0n && fs.realpathSync.native(directory)===directory);
  const fd=fs.openSync(directory,O_RDONLY|O_DIRECTORY|O_NOFOLLOW|O_NONBLOCK);
  fds.push(fd);
  check(same(s,opened(fd)));
  return {...pin,fd,s};
}
function verifyDirectory({directory,fd,s,held,birthtimeNs}) {
  const live=held();
  check(same(s,live) && (!birthtimeNs || birthtimeNs===live.birthtimeNs));
  check(same(s,opened(fd)) && same(s,stat(directory)) && fs.realpathSync.native(directory)===directory);
}
function optionalStat(file,optional) {
  try { return stat(file); }
  catch (e) {
    if (optional && e.code==='ENOENT') return null;
    throw e;
  }
}

// Only enumerate known directories. Never descend through an observed name.
function enumerate(dirs,limits,optional) {
  const listing=new Map();
  for (const dir of dirs) {
    verifyDirectory(dir);
    const expected=new Set(dirs.filter(d=>d.name && path.dirname(d.directory)===dir.directory)
      .map(d=>path.basename(d.directory)));
    const files=[...limits.keys()].filter(n=>path.dirname(n)===dir.name);
    for (const name of files) expected.add(path.basename(name));
    const stream=fs.opendirSync(dir.directory,{bufferSize:8});
    try {
      let entry;
      while ((entry=stream.readSync())!==null) {
        check(expected.delete(entry.name));
        const name=dir.name ? dir.name+'/'+entry.name : entry.name;
        const s=stat(path.join(dir.directory,entry.name));
        if (limits.has(name)) {
          check(s.isFile() && owner(s) && s.nlink===1n && (s.mode & 0o7077n)===0n && s.size<=BigInt(limits.get(name)));
          listing.set(name,s);
        } else check(s.isDirectory());
      }
    } finally { stream.closeSync(); }
    for (const leaf of expected) {
      const name=dir.name+'/'+leaf;
      check(optional.has(name) && optionalStat(path.join(dir.directory,leaf),true)===null);
      listing.set(name,null);
    }
    verifyDirectory(dir);
  }
  check(listing.size===limits.size);
  return listing;
}

function readFile(file,prior,limit) {
  const fd=fs.openSync(file,O_RDONLY|O_NOFOLLOW|O_NONBLOCK);
  try {
    const s=opened(fd);
    check(s.isFile() && owner(s) && same(prior,s) && s.size>=0n && s.size<=BigInt(limit));
    const bytes=Buffer.alloc(Number(s.size));
    let offset=0;
    while (offset<bytes.length) {
      const count=fs.readSync(fd,bytes,offset,bytes.length-offset,offset);
      check(count>0);
      offset+=count;
    }
    check(fs.readSync(fd,Buffer.alloc(1),0,1,offset)===0);
    check(same(s,opened(fd)) && same(s,stat(file)));
    return bytes;
  } finally { fs.closeSync(fd); }
}

function scan(handle,op,fds) {
  check([O_NOFOLLOW,O_NONBLOCK,O_DIRECTORY].every(flag=>Number.isInteger(flag) && flag!==0));
  const pins=pinsFor(handle);
  check(pins);
  const {limits,optional}=layout(op);
  const dirs=pins.map(pin=>pinDirectory(pin,fds));
  const first=enumerate(dirs,limits,optional);
  const rows=[], identities=[];
  for (const name of [...limits.keys()].sort()) {
    const prior=first.get(name);
    if (prior===null) {
      rows.push(Object.freeze({name,type:'error',value:'ENOENT'}));
      identities.push(Object.freeze({name,dev:null,ino:null}));
      continue;
    }
    const dir=dirs.find(d=>d.name===path.dirname(name));
    verifyDirectory(dir);
    const value=readFile(path.join(dir.directory,path.basename(name)),prior,limits.get(name));
    verifyDirectory(dir);
    rows.push(Object.freeze({name,type:'regular',value}));
    identities.push(Object.freeze({name,dev:String(prior.dev),ino:String(prior.ino)}));
  }
  // A second independent pass catches different observed bytes even if the
  // filesystem reports identical timestamps. There is no atomic snapshot.
  for (const row of rows) {
    if (row.type!=='regular') continue;
    const dir=dirs.find(d=>d.name===path.dirname(row.name));
    verifyDirectory(dir);
    const file=path.join(dir.directory,path.basename(row.name));
    check(row.value.equals(readFile(file,first.get(row.name),limits.get(row.name))));
    verifyDirectory(dir);
  }
  const last=enumerate(dirs,limits,optional);
  for (const [name,s] of first) {
    const now=last.get(name);
    check(s===null ? now===null : now!==null && same(s,now));
  }
  for (const dir of dirs) verifyDirectory(dir);
  return Object.freeze({rows:Object.freeze(rows),identities:Object.freeze(identities)});
}
function observeInventory(handle,operationId) {
  const fds=[];
  let result,writeEpoch;
  try {
    writeEpoch=stableWriteEpoch(handle);
    result=scan(handle,operationId,fds);
  }
  catch { result=null; }
  finally {
    for (const fd of fds.reverse()) {
      try { fs.closeSync(fd); } catch { result=null; }
    }
  }
  check(stableWriteEpoch(handle)===writeEpoch && result);
  return result;
}
module.exports=Object.freeze({observeInventory});
