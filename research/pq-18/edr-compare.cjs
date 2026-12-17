'use strict';
// Run only in a disposable checkout. The underlying suites refresh their result files.
const {spawnSync}=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const read=name=>JSON.parse(fs.readFileSync(path.join(__dirname,'results',name+'.json')));
const hashes=[];
for(let i=0;i<3;i++) {
  for(const name of ['local-node-tests','relay-tests','relay-a3-tests']) {
    const p=spawnSync(process.execPath,[path.join(__dirname,name+'.cjs')],{
      cwd:path.resolve(__dirname,'../..'),timeout:180000,encoding:'utf8'});
    assert.equal(p.status,0,name+' failed at run '+(i+1));
  }
  const local=read('local-node-tests'),relay=read('relay-tests');
  const a3=read('relay-a3-tests');
  assert(local.passed===29 && relay.passed===76 && a3.passed===42);
  for(const suite of [a3,relay])assert.equal(new Set(suite.checks).size,suite.passed);
  const normalized=[local.checks,local.traces.map(({head,...t})=>t),local.matrix.map(({head,...m})=>m),relay.checks,relay.traces,a3.checks];
  const hash=require('node:crypto').createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
  console.log(i+1,local.passed,relay.passed,a3.passed,hash);
  hashes.push(hash);
}
assert.equal(new Set(hashes).size,1);
const report={platform:process.platform,arch:process.arch,node:process.version,
  hardhat:require('../pq-01/node_modules/hardhat/package.json').version,
  runs:3,local:29,relay:76,a3:42,normalizedSha256:hashes[0]};
if(process.argv[2]==='--check') assert.equal(hashes[0],read('edr-comparison').normalizedSha256);
else fs.writeFileSync(path.join(__dirname,'results/edr-comparison.json'),JSON.stringify(report,null,2)+'\n');

// Emit only the sanitized result records for independent offline review.
if(process.argv[2]==='--check' && process.env.GITHUB_ACTIONS==='true') {
  fs.writeFileSync(path.join(__dirname,'results/runner-comparison.json'),JSON.stringify(report,null,2)+'\n');
  for(const check of read('relay-a3-tests').checks) console.log('A3_CHECK',JSON.stringify(check));
  console.log('EDR_REPORT',JSON.stringify(report));
  const relay=read('relay-tests');
  for(const check of relay.checks) console.log('EDR_CHECK',JSON.stringify(check));
  for(const trace of relay.traces) console.log('EDR_TRACE',JSON.stringify(trace));
  console.log('EDR_SCOPE',JSON.stringify(relay.scope));
}
