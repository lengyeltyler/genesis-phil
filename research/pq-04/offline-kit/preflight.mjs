// Public-data offline preflight. No network, private key, signing or wallet operations.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {slh_dsa_sha2_128s as slh} from '@noble/post-quantum/slh-dsa.js';
import {keccak_256} from '@noble/hashes/sha3.js';
const root=path.dirname(fileURLToPath(import.meta.url));
const read=n=>JSON.parse(fs.readFileSync(path.join(root,'fixtures',n),'utf8'));
const bytes=h=>Uint8Array.from(Buffer.from(h.replace(/^0x/,''),'hex'));
const hex=b=>'0x'+Buffer.from(b).toString('hex');
function abi(types,values){return '0x'+values.map((v,i)=>{
 if(types[i]==='bytes32'){assert.match(v,/^0x[0-9a-fA-F]{64}$/);return v.slice(2);}
 if(types[i]==='address'){assert.match(v,/^0x[0-9a-fA-F]{40}$/);return v.slice(2).padStart(64,'0');}
 const match=/^uint(8|64|256)$/.exec(types[i]);assert(match);const n=BigInt(v);assert(n>=0n&&n<(1n<<BigInt(match[1])));return n.toString(16).padStart(64,'0');
 }).join('');}
const vectors=read('signing-vectors.json');
for(const v of vectors){const encoded=abi(v.types,v.values);assert.equal(encoded,v.encoded);assert.equal(hex(keccak_256(bytes(encoded))),v.digest);}
const nist=read('nist-pure-128s.json');let valid=0,invalid=0;
for(const t of nist.tests){assert.equal(slh.verify(bytes(t.signature),bytes(t.message),bytes(t.pk),{context:bytes(t.context)}),t.expected,'NIST test '+t.tcId);if(t.expected)valid++;else invalid++;}
const result={status:'PASS',node:process.version,platform:process.platform,architecture:process.arch,abi_vectors:vectors.length,nist_valid:valid,nist_invalid:invalid,private_keys_created:0,network_operations:0,physical_offline_status:'NOT established by this program; verify device/network state separately'};
console.log(JSON.stringify(result,null,2));
