const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const MAX_BYTES=4*1024*1024;
function atomic(file,value){const bytes=Buffer.from(JSON.stringify(value));assert(bytes.length<=MAX_BYTES,'file capacity: prior file preserved');const tmp=file+'.tmp-'+crypto.randomBytes(12).toString('hex');let fd;try{fd=fs.openSync(tmp,'wx',0o600);fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;fs.renameSync(tmp,file);const d=fs.openSync(path.dirname(file),'r');try{fs.fsyncSync(d);}finally{fs.closeSync(d);}}finally{if(fd!==undefined)fs.closeSync(fd);if(fs.existsSync(tmp))fs.unlinkSync(tmp);}}
function read(file){const s=fs.lstatSync(file);assert(s.isFile()&&!s.isSymbolicLink()&&s.size<=MAX_BYTES,'file type/size');assert.equal(s.mode&0o077,0,'private file permissions required');return JSON.parse(fs.readFileSync(file,'utf8'));}
function seal(value,password){
 assert(typeof password==='string'&&password.length>=16,'use at least 16 characters for the lab unlock password');
 const salt=crypto.randomBytes(16),iv=crypto.randomBytes(12),key=crypto.scryptSync(password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024}),plain=Buffer.from(JSON.stringify(value));
 try{const c=crypto.createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from('Phil.PQ16.EncryptedRecord.v1'));const ciphertext=Buffer.concat([c.update(plain),c.final()]);return {schema:'Phil.PQ16.EncryptedRecord.v1',salt:salt.toString('hex'),iv:iv.toString('hex'),tag:c.getAuthTag().toString('hex'),ciphertext:ciphertext.toString('hex')};}
 finally{key.fill(0);plain.fill(0);}
}
function unseal(v,password){assert.equal(v.schema,'Phil.PQ16.EncryptedRecord.v1');for(const [k,n] of [['salt',16],['iv',12],['tag',16]])assert(new RegExp('^[0-9a-f]{'+2*n+'}$').test(v[k]));assert(typeof v.ciphertext==='string'&&/^(?:[0-9a-f]{2})+$/.test(v.ciphertext));const key=crypto.scryptSync(password,Buffer.from(v.salt,'hex'),32,{N:32768,r:8,p:1,maxmem:64*1024*1024});let plain;try{const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(v.iv,'hex'));d.setAAD(Buffer.from('Phil.PQ16.EncryptedRecord.v1'));d.setAuthTag(Buffer.from(v.tag,'hex'));plain=Buffer.concat([d.update(Buffer.from(v.ciphertext,'hex')),d.final()]);return JSON.parse(plain);}finally{key.fill(0);if(plain)plain.fill(0);}}
module.exports={atomic,read,seal,unseal,MAX_BYTES};
