// Claude review 22: does ext4 recycle a deleted directory's inode for the next mkdir? (throwaway dirs only)
const fs=require('fs'),os=require('os'),path=require('path');
const base=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'claude22-ino-'));
let reused=0,n=50;const samples=[];
for(let i=0;i<n;i++){const d=path.join(base,'authority');fs.mkdirSync(d,{mode:0o700});const a=fs.lstatSync(d,{bigint:true});
  fs.writeFileSync(path.join(d,'metadata.json'),'x',{mode:0o600});fs.rmSync(d,{recursive:true});
  fs.mkdirSync(d,{mode:0o700});const b=fs.lstatSync(d,{bigint:true});if(a.ino===b.ino&&a.dev===b.dev)reused++;if(i<3)samples.push([String(a.ino),String(b.ino)]);fs.rmSync(d,{recursive:true});}
// Same with files (rm then create).
let freused=0;for(let i=0;i<n;i++){const f=path.join(base,'f');fs.writeFileSync(f,'a');const a=fs.lstatSync(f,{bigint:true});fs.unlinkSync(f);fs.writeFileSync(f,'a');const b=fs.lstatSync(f,{bigint:true});if(a.ino===b.ino)freused++;fs.unlinkSync(f);}
fs.rmSync(base,{recursive:true});
console.log(JSON.stringify({dirInodeReusedAfterRmMkdir:reused+'/'+n,fileInodeReusedAfterUnlinkCreate:freused+'/'+n,samples}));
