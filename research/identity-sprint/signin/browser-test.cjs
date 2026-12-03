const assert=require('node:assert/strict');
module.exports=async function verifyIndependentSite(signer,address){
  const opened=signer.waitForEvent('popup');await signer.click('#openSite');const site=await opened;
  const message=(text)=>site.waitForFunction(t=>document.querySelector('#status').textContent===t,text,{timeout:45000});
  const consent=signer.locator('#consent');
  await message('Sign in again with the current Phil key.');
  assert.notEqual(new URL(site.url()).origin,new URL(signer.url()).origin);
  await site.click('#signin');
  await consent.waitFor({state:'visible'});assert((await consent.textContent()).includes(new URL(site.url()).origin));
  const submitted=site.waitForRequest(r=>new URL(r.url()).pathname==='/verify');
  await signer.click('#approve');await message('Signed in.');
  const signed=(await submitted).postDataJSON();
  const replay=await site.evaluate(async proof=>(await fetch('/verify',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(proof)})).status,signed);
  assert.equal(replay,401);
  await site.fill('#name','Phil rehearsal');await site.click('#save');await message('Profile saved.');
  await site.click('#holder');await message('Current Phil holder.');
  signer.once('dialog',d=>d.accept());await signer.click('#rotateDaily');
  await signer.waitForFunction(()=>document.querySelector('#out').textContent==='Daily key rotated. Return to the open site session.',undefined,{timeout:90000});
  await site.fill('#name','This edit must be rejected');await site.click('#save');await message('Sign in again with the current Phil key.');
  // A signed-out site's attempt to present a request with a different audience must never open approval.
  await site.evaluate(async account=>{
    const r=await fetch('/challenge',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({account})});
    const c=await r.json();c.origin='https://other.invalid';opener.postMessage({type:'phil-request',challenge:c},'http://127.0.0.1:8789');
  },address);
  await signer.waitForTimeout(250);assert(!await consent.isVisible());
  await site.click('#signin');await consent.waitFor({state:'visible'});await signer.click('#approve');await message('Signed in.');
  assert.equal(await site.inputValue('#name'),'Phil rehearsal');
  assert((await site.locator('#identity').textContent()).includes(address));
  console.log('INDEPENDENT SITE PASSED: explicit origin consent, replay and foreign audience rejection, separate holder check, stale session denied before profile write, same saved profile after daily rotation.');
};
