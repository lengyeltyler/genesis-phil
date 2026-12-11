'use strict';
// Read-only signer decryption copied from PQ-17. No signing or writer exports.
const crypto=require('node:crypto');
const json=x=>JSON.stringify(x),NEED=(x,m)=>{if(!x)throw new Error(m);};
const schema='Phil.PQ16.EncryptedLabSigner.v1',N=32768,r=8,p=1;
function canonical(x){if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>json(k)+':'+canonical(x[k])).join(',')+'}';return json(x);}
function unseal(data,password){
 const b=JSON.parse(data);NEED(Object.keys(b).sort().join(',')==='ciphertext,iv,kdf,salt,schema,tag','backup fields');NEED(b.schema===schema&&canonical(b.kdf)===canonical({name:'scrypt',N,r,p}),'backup/KDF version');
 for(const [field,n]of [['salt',16],['iv',12],['tag',16]])NEED(new RegExp('^[0-9a-f]{'+n*2+'}$').test(b[field]),'backup encoding');
 NEED(typeof b.ciphertext==='string'&&/^(?:[0-9a-f]{2})+$/.test(b.ciphertext)&&b.ciphertext.length<=2*1024*1024,'ciphertext encoding');
 const key=crypto.scryptSync(password,Buffer.from(b.salt,'hex'),32,{N,r,p,maxmem:64*1024*1024});let plain;
 try{const d=crypto.createDecipheriv('aes-256-gcm',key,Buffer.from(b.iv,'hex'));d.setAAD(Buffer.from(canonical({schema:b.schema,kdf:b.kdf,salt:b.salt,iv:b.iv})));d.setAuthTag(Buffer.from(b.tag,'hex'));plain=Buffer.concat([d.update(Buffer.from(b.ciphertext,'hex')),d.final()]);return JSON.parse(plain);}
 finally{key.fill(0);if(plain)plain.fill(0);}
}

module.exports={unseal,canonical};
