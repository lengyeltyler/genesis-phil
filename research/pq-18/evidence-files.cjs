'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function privatePath(file,directory=false){
  const full=path.resolve(file);let part=path.parse(full).root;
  for(const n of full.slice(part.length).split(path.sep)){part=path.join(part,n);assert(!fs.lstatSync(part).isSymbolicLink(),'symlink path refused');}
  const st=fs.statSync(full);assert(directory?st.isDirectory():st.isFile(),'file type');assert.equal(st.mode&0o077,0,'private permissions required');if(process.getuid)assert.equal(st.uid,process.getuid(),'file owner');return full;
}
function read(file,max){privatePath(file);const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW);try{const st=fs.fstatSync(fd);assert(st.isFile()&&st.size<=max,'file size');assert.equal(st.mode&0o077,0,'opened file permissions');if(process.getuid)assert.equal(st.uid,process.getuid(),'opened file owner');return fs.readFileSync(fd);}finally{fs.closeSync(fd);}}
function inventory(dir,max){privatePath(dir,true);const names=fs.readdirSync(dir);assert(names.length<=max,'inventory capacity');return names.sort();}
module.exports={privatePath,read,inventory,sha};
