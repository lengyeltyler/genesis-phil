const {openLab}=require('./workflow.cjs'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
async function main(){
 const journalDirectory=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'phil-pq11-regression-'));
 const lab=await openLab({testing:true,journalDirectory}),checks=[],transcript=[];
 const record=x=>{transcript.push(x);return x;};
 const approve=async(display,digest)=>{assert(display.includes(digest));return 'APPROVE '+digest;};
 async function refuse(name,fn){await assert.rejects(fn);checks.push(name);}
 async function signed(kind){const op=await lab.prepare(kind);record(await lab.review(op.id));record(await lab.sign(op.id,0,approve));return record(await lab.sign(op.id,2,approve));}
 try{
  const a=await lab.prepare('eth');assert.equal(a.state,'prepared');a.request.amount='999999';assert.equal(lab.list()[0].request.amount,'1000');checks.push('public snapshots cannot mutate signed intent');
  await refuse('unsigned submission refused',()=>lab.submit(a.id));
  await refuse('wrong confirmation refused',()=>lab.sign(a.id,0,async()=> 'NO'));
  record(await lab.review(a.id));assert.equal((await lab.sign(a.id,0,approve)).state,'partially_signed');
  await refuse('partial quorum refused',()=>lab.submit(a.id));await refuse('duplicate signer refused',()=>lab.sign(a.id,0,approve));
  await refuse('forged signer response rejected',async()=>lab.testing.assertBadResponse(a.id));
  assert.equal((await lab.sign(a.id,2,approve)).state,'signed');record(await lab.submit(a.id));assert.equal(record(await lab.reconcile(a.id)).state,'confirmed_local');checks.push('ETH separate review sign submit confirm stages');
  await refuse('duplicate submission refused',()=>lab.submit(a.id));
  const b=await signed('token');lab.testing.lostReply();assert.equal(record(await lab.submit(b.id)).state,'submission_unknown');assert.equal(record(await lab.reconcile(b.id)).state,'confirmed_local');checks.push('accepted transaction with lost reply reconciles by precomputed hash');
  const c=await signed('token');lab.testing.tokenFailure();record(await lab.submit(c.id));assert.equal(record(await lab.reconcile(c.id)).state,'confirmed_failed_local');checks.push('receipt status one plus failed asset event is not success');await lab.testing.resetToken();
  const receiver=await lab.testing.feeFailure(),d=await lab.prepare('eth');lab.testing.changeFee(d.id,receiver);await lab.sign(d.id,0,approve);await lab.sign(d.id,2,approve);record(await lab.submit(d.id));assert.equal(record(await lab.reconcile(d.id)).state,'reverted_local');checks.push('outer revert is distinguished from committed asset failure');
  const rev=await signed('revoke'),snap=await lab.testing.snapshot();record(await lab.submit(rev.id));assert.equal(record(await lab.reconcile(rev.id)).state,'confirmed_local');checks.push('revocation confirmed by matching nonce event');
  const stale=await lab.prepare('eth');await lab.testing.revert(snap);assert.equal(record(await lab.reconcile(rev.id)).state,'reorged');checks.push('disappearing receipt downgrades prior confirmation');
  await refuse('stale operation rejected after nonce rollback',()=>lab.review(stale.id));
  fs.writeFileSync(path.join(__dirname,'results/regression.json'),JSON.stringify({schema:'Phil.PQ11.WorkflowRegression.v1',checks,transcript,scope:'Local single-process test; synthetic keys and publisher. Not independent security review or Ethereum finality.'},null,2)+'\n');
  console.log(JSON.stringify({passed:checks.length,checks},null,2));
 }finally{await lab.close();fs.rmSync(journalDirectory,{recursive:true,force:true});}
}
main().catch(err=>{console.error(err);process.exitCode=1;});
