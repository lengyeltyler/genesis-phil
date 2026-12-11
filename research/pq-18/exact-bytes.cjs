'use strict';
// Standalone byte primitives only; not connected to store, scanner or execution.
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const MAX_BYTES=512*1024;
function limit(max){assert(Number.isSafeInteger(max)&&max>=0&&max<=MAX_BYTES,'invalid byte limit');}
function checked(bytes,max){limit(max);assert(Buffer.isBuffer(bytes),'Buffer required');assert(bytes.length<=max,'byte capacity');}
function digest(bytes,max=MAX_BYTES){checked(bytes,max);return crypto.createHash('sha256').update(bytes).digest('hex');}
function encode(bytes,max=MAX_BYTES){checked(bytes,max);return bytes.toString('base64');}
function decode(text,max=MAX_BYTES){
 limit(max);assert(typeof text==='string','base64 string required');
 assert(text.length<=4*Math.ceil(max/3),'encoded capacity');
 assert(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?(?![\s\S])/.test(text),'base64 pattern');
 const bytes=Buffer.from(text,'base64');assert.equal(bytes.toString('base64'),text,'noncanonical base64');
 assert(bytes.length<=max,'decoded capacity');return bytes;
}
module.exports=Object.freeze({MAX_BYTES,digest,encode,decode});
