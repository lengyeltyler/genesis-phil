'use strict';
// Integration check against a running disposable activity viewer. Never accepts remote URLs.
const assert=require('node:assert/strict');
async function run(base){
  assert(/^http:\/\/127\.0\.0\.1:[0-9]{1,5}\/[0-9a-f]{48}\/$/.test(base));
  const origin=new URL(base).origin;
  const read=async()=> (await fetch(base+'snapshot',{redirect:'error'})).json();
  const s=await read();
  assert.equal(s.phase,'ready');
  const input={type:'eth',recipient:s.drafts[0].recipient,amount:'12345'};
  async function send(body,code=200,headers={}){
    const res=await fetch(base+'review',{method:'POST',redirect:'error',
      headers:{origin,'Content-Type':'application/json',...headers},
      body:typeof body==='string'?body:JSON.stringify(body)});
    assert.equal(res.status,code);
    if(code!==200)return;
    const r=await res.json();
    assert.equal(r.executable,false);
    assert.equal(r.account,s.account);
    assert.deepEqual(r.fingerprints,s.slots.map(slot=>slot.fingerprint));
    assert.equal(new Set(r.fingerprints).size,3);
    assert.equal(r.request.nonce,s.nonceAtStart);
    assert.equal(r.request.amount,body.amount);
    assert.equal(r.request.recipient,body.recipient);
    assert.equal(r.request.fee,s.drafts[0].fee);
    assert.equal(r.request.asset,body.type==='eth'?'0x'+'0'.repeat(40):s.token);
    assert.equal(r.checkpoint.chainId,'31337');
    assert(BigInt(r.checkpoint.blockNumber)>BigInt(s.block));
    assert.match(r.digest,/^0x[0-9a-f]{64}$/);
    return r;
  }
  const a=await send(input);
  const b=await send({...input,type:'token',recipient:'0x'+'1'.repeat(40),amount:s.units});
  assert.notEqual(a.digest,b.digest);
  await send({...input,amount:String(BigInt(s.wei)-BigInt(s.drafts[0].fee))});
  for(const recipient of [s.account,s.token,'0x'+'0'.repeat(40)])await send({...input,recipient},422);
  await send({...input,amount:s.wei},422);
  await send({...input,type:'token',amount:String(BigInt(s.units)+1n)},422);
  for(const altered of [{signers:[0,2]},{approvals:2},{fee:'0'},{nonce:'2'},{type:'sign'},{amount:'01'},{amount:1},{amount:'0'},{amount:'9'.repeat(300)}])
    await send({...input,...altered},400);
  await send(JSON.stringify(input).replace('{','{"type":"token",'),400);
  await send(input,404,{origin:'https://example.invalid'});
  await send(input,400,{'Content-Type':'text/plain'});
  assert.deepEqual(await read(),s);
  console.log('3 unsigned reviews, 17 refusals, unchanged public snapshot');
}
run(process.argv[2]).catch(err=>{console.error(err.message);process.exitCode=1});
