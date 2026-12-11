// Key-unlock material is independent of the growing operation collection.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto'),D=require('./storage.cjs');
const MAX_OPERATION_BYTES=256*1024,MAX_OPERATIONS=10000,terminal=new Set(['confirmed_local','confirmed_failed_local','reverted_local']);
const fingerprint=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
function serialize(op){const result={...op,signatures:[...op.signatures]};
 // The raw signed transaction and request remain in the durable journal for reorg/retry checks.
 if(op.hash&&op.journal&&terminal.has(op.state)){delete result.data;delete result.display;delete result.outcome;result.approvedSlots=result.approvedSlots||result.signatures.map(([slot])=>slot);result.signatures=[];result.compacted=true;}
 return result;
}
function open(directory){const dir=path.join(directory,'operations');fs.mkdirSync(dir,{recursive:true,mode:0o700});const hashes=new Map(),indexFile=path.join(directory,'operations-index.json');let knownCount=-1;
 function names(){const files=fs.readdirSync(dir);assert(files.every(n=>/^[1-9][0-9]*\.json$/.test(n)||n.includes('.tmp-')),'unrecognized operation filename');const records=files.filter(n=>/^[1-9][0-9]*\.json$/.test(n));assert(records.length<=MAX_OPERATIONS,'operation count limit');return records.sort((a,b)=>Number(a.slice(0,-5))-Number(b.slice(0,-5)));}
 function load(password,enrollment,sessionId){hashes.clear();const index=D.unseal(D.read(indexFile),password);assert.equal(index.schema,'Phil.PQ16.OperationIndex.v1');assert.equal(index.sessionId,sessionId);assert(Number.isSafeInteger(index.count)&&index.count>=0&&index.count<=MAX_OPERATIONS);const files=names();assert(files.length>=index.count,'missing indexed operation');files.forEach((f,i)=>assert.equal(f,String(i+1)+'.json','operation sequence gap'));knownCount=index.count;return files.map(file=>{const data=D.unseal(D.read(path.join(dir,file)),password);assert.equal(data.schema,'Phil.PQ16.Operation.v1');assert.equal(data.sessionId,sessionId,'operation/session mismatch');assert.deepEqual(data.enrollment,enrollment);assert.equal(data.operation.id,file.slice(0,-5));hashes.set(data.operation.id,fingerprint(data.operation));return data.operation;});}
 function save(operations,password,enrollment,sessionId){assert(operations.size<=MAX_OPERATIONS,'operation count limit');assert(operations.size>=Math.max(knownCount,0),'operation count rollback');let expected=1;for(const id of [...operations.keys()].sort((a,b)=>Number(a)-Number(b)))assert.equal(id,String(expected++),'operation sequence gap');const writes=[];const index=operations.size!==knownCount?D.seal({schema:'Phil.PQ16.OperationIndex.v1',sessionId,count:operations.size},password):null;
  // Preflight every dirty record before replacing any record. Disk failures still fail closed.
  for(const op of operations.values()){assert(/^[1-9][0-9]*$/.test(op.id));const record=serialize(op),sum=fingerprint(record);if(hashes.get(op.id)===sum)continue;const sealed=D.seal({schema:'Phil.PQ16.Operation.v1',sessionId,enrollment,operation:record},password);assert(Buffer.byteLength(JSON.stringify(sealed))<=MAX_OPERATION_BYTES,'operation capacity: previous records preserved');writes.push({id:op.id,sealed,sum});}
  for(const w of writes){D.atomic(path.join(dir,w.id+'.json'),w.sealed);hashes.set(w.id,w.sum);}
  if(index){D.atomic(indexFile,index);knownCount=operations.size;}
 }
 return {load,save,count:()=>names().length};
}
module.exports={open,serialize,MAX_OPERATION_BYTES,MAX_OPERATIONS};
