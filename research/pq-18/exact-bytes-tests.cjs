'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),B=require('./exact-bytes.cjs'),V=require('./exact-bytes-vectors.json');
const checks=[];function test(name,fn){fn();checks.push(name);console.log('PASS '+name);}
for(const v of V.valid)test('vector '+v.name,()=>{const bytes=Buffer.from(v.hex,'hex'),before=Buffer.from(bytes);assert.equal(B.digest(bytes),v.sha256);assert.equal(B.encode(bytes),v.base64);assert.deepEqual(B.decode(v.base64),bytes);assert.deepEqual(bytes,before);});
for(const [i,v]of V.invalidBase64.entries())test('reject noncanonical vector '+i,()=>assert.throws(()=>B.decode(v)));
test('JSON meaning does not erase byte differences',()=>{const rows=V.valid.filter(v=>['json','order','space','newline'].includes(v.name));assert.equal(new Set(rows.map(v=>v.sha256)).size,4);});
test('exact maximum and one byte over',()=>{const bytes=Buffer.alloc(B.MAX_BYTES,255),encoded=B.encode(bytes);assert.deepEqual(B.decode(encoded),bytes);assert.throws(()=>B.digest(Buffer.alloc(B.MAX_BYTES+1)));assert.throws(()=>B.encode(Buffer.alloc(B.MAX_BYTES+1)));assert.throws(()=>B.decode(Buffer.alloc(B.MAX_BYTES+1).toString('base64')));});
test('decoded limit checked even when encoded length fits',()=>{assert.throws(()=>B.decode('Zm8=',1));assert.deepEqual(B.decode('Zg==',1),Buffer.from('f'));assert.deepEqual(B.decode('',0),Buffer.alloc(0));});
test('input types and limits are strict',()=>{for(const x of [-1,0.5,NaN,Infinity,B.MAX_BYTES+1])assert.throws(()=>B.decode('',x));assert.throws(()=>B.digest('abc'));assert.throws(()=>B.encode(new Uint8Array(1)));assert.throws(()=>B.decode(Buffer.from('Zg==')));});
test('decoding returns independent byte buffers',()=>{const a=B.decode('Zg==');a[0]=0;assert.equal(B.decode('Zg==').toString(),'f');assert(Object.isFrozen(B));});
fs.writeFileSync(path.join(__dirname,'results/exact-bytes-tests.json'),JSON.stringify({passed:checks.length,checks,platform:process.platform,node:process.version,scope:'Standalone pure byte helpers; no format, store, scanner, export or execution integration.'},null,2)+'\n');
console.log('Passed '+checks.length+' exact byte checks.');
