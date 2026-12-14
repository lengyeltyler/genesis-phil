'use strict';
// Claude review 27: R26-2 confirmation. Child per umask, private TMPDIR, mask active throughout.
const {spawnSync,execFileSync}=require('node:child_process'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const OUT=process.argv[2],here=__dirname,res={};
const parent=fs.mkdtempSync(path.join(os.tmpdir(),'claude27-mask-'));
try{
for(const mask of ['0277','0377','0022']){
  const dir=fs.mkdtempSync(path.join(parent,'m'+mask+'-'));
  const code=`const fs=require('fs'),path=require('path');process.umask(0o${mask.slice(1)});
   const d=require(${JSON.stringify(here)}+'/journal-v3-disposable.cjs');const fds=()=>fs.readdirSync('/proc/self/fd').length;
   const o={umaskDuring:process.umask().toString(8)};const f0=fds();const h=d.createDisposable();o.fdsHeld=fds()-f0;
   o.lockMode=(fs.statSync(h.root+'.lock').mode&0o7777).toString(8);
   try{d.disposeDisposable(h);o.dispose='ok';}catch(e){o.dispose='threw:'+e.message;}
   o.fdsAfter=fds()-f0;o.umaskAfterDispose=process.umask().toString(8);
   o.rootExists=fs.existsSync(h.root);o.lockExists=fs.existsSync(h.root+'.lock');
   o.parentEntries=fs.readdirSync(path.dirname(h.root));console.log(JSON.stringify(o));`;
  const r=spawnSync(process.execPath,['-e',code],{env:{...process.env,TMPDIR:dir},encoding:'utf8'});
  let o;try{o=JSON.parse(r.stdout.trim());}catch{o={raw:(r.stdout+r.stderr).slice(0,400)};}
  o.status=r.status;res[mask]=o;
}
// strace of one 0277 lifecycle when available.
try{const dir=fs.mkdtempSync(path.join(parent,'strace-'));
  execFileSync('strace',['-f','-e','trace=mkdir,chmod,fchmodat,rename,renameat,renameat2,rmdir,unlinkat','-o',path.join(dir,'t.txt'),process.execPath,'-e',
   `process.umask(0o277);const d=require(${JSON.stringify(here)}+'/journal-v3-disposable.cjs');d.disposeDisposable(d.createDisposable());`],{env:{...process.env,TMPDIR:dir}});
  res.strace277=fs.readFileSync(path.join(dir,'t.txt'),'utf8').split('\n').filter(l=>/retire|rename/.test(l)&&!/resumed/.test(l))
   .map(l=>l.replace(/^\d+\s+/,'').split(dir).join('P').replace(/phil-inventory-[A-Za-z0-9]+/g,'PI').replace(/retire-[A-Za-z0-9]+/g,'retire-X'));
  res.straceLeftovers=fs.readdirSync(dir).filter(n=>n!=='t.txt');
}catch(e){res.strace277='unavailable:'+e.message;}
res.leftoversInParent=execFileSync('find',[parent,'-mindepth','2','-printf','%P\\n']).toString().split('\n').filter(Boolean).filter(l=>!/\/t\.txt$/.test(l));
}finally{fs.rmSync(parent,{recursive:true,force:true});}
res.parentRemoved=!fs.existsSync(parent);
if(OUT)fs.writeFileSync(OUT,JSON.stringify(res,null,2)+'\n');console.log(JSON.stringify(res,null,1));
