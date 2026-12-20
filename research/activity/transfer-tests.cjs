'use strict';
// Inspect an already completed local run. Never start a payment in this test.
const assert=require('node:assert/strict');
async function check(base){
  assert(/^http:\/\/127\.0\.0\.1:[0-9]{1,5}\/[0-9a-f]{48}\/$/.test(base));
  const origin=new URL(base).origin;
  const get=async path=>{
    const response=await fetch(base+path,{redirect:'error'});
    assert.equal(response.status,200);
    return response;
  };
  assert.match(await (await get('')).text(),/<title>Phil · Local payment rehearsal<\/title>/);
  const read=async()=> (await get('snapshot')).json();
  const s=await read();
  assert.equal(s.phase,'complete','Wait for confirmation and signer cleanup.');
  assert.deepEqual(s.steps.map(x=>x.state),['reviewed','partially_signed','signed','submitted','confirmed_local']);
  assert.deepEqual(s.steps.map(x=>x.slots),[[],[0],[0,2],[0,2],[0,2]]);
  assert.match(s.steps[0].digest,/^0x[0-9a-f]{64}$/);
  assert.equal(new Set(s.steps.map(x=>x.digest)).size,1);
  assert(s.steps.slice(0,3).every(step=>step.hash===null));
  assert.match(s.steps[3].hash,/^0x[0-9a-f]{64}$/);
  assert.equal(s.steps[3].hash,s.steps[4].hash);
  assert.equal(new Set(s.fingerprints).size,2);
  assert.deepEqual([BigInt(s.before)-BigInt(s.after),s.credited,s.feePaid,s.nonceBefore,s.nonceAfter],
    [1010n,'1000','10','0','1']);
  assert.deepEqual(Object.keys(s).sort(),[
    'account','after','amount','before','beneficiary','block','credited','fee','feePaid','fingerprints',
    'nonceAfter','nonceBefore','phase','recipient','started','steps'
  ].sort());
  for(const step of s.steps)assert.deepEqual(Object.keys(step).sort(),['digest','hash','slots','state']);
  const refused=async(path,method='GET',headers={})=>{
    const response=await fetch(base+path,{method,headers,redirect:'error'});
    assert.equal(response.status,404);
  };
  for(const path of ['sign','submit','review','snapshot',''])await refused(path,'POST',{origin});
  for(const path of ['sign','submit','review','snapshot?amount=100','replacement','ethers.js'])await refused(path);
  await refused('snapshot','GET',{origin:'https://example.invalid'});
  await get('');
  assert.deepEqual(await read(),s);
  console.log('5 stages, fixed payment and receipt verified, 12 refused routes or origins, unchanged snapshot');
}
check(process.argv[2]).catch(err=>{console.error(err.message);process.exitCode=1});
