// Re-open the profile bookmark in WebKit with no Mac endpoint and a provisioned local key.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {webkit}=require('../mobile/node_modules/playwright'),{build}=require('../mobile/node_modules/esbuild');
const e=require('ethers'),hash=require('../signin/challenge.cjs'),buildPilot=require('./build.cjs');
const {account,collection}=require('./settings.cjs');
async function run(){
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'phil-bookmark-'));
  let browser;
  try{
    await buildPilot(tmp,process.env.PHIL_NOBLE_SRC);
    const noble=path.resolve(process.env.PHIL_NOBLE_SRC,'src/ml-dsa.ts'),modulePath=path.join(tmp,'noble.cjs');
    await build({entryPoints:[noble],bundle:true,platform:'node',format:'cjs',outfile:modulePath,
      alias:{'@noble/hashes':path.resolve(__dirname,'../mobile/node_modules/@noble/hashes')}});
    const mldsa=require(modulePath).ml_dsa44,seed=e.randomBytes(32),pair=mldsa.keygen(seed);
    const site='https://phil-profile-s6.pilot.workers.dev',signer=site.replace('profile','signer');
    const session='eip155:11155111/'+collection+'/'+account;
    const gallery=site.replace('profile-s6','gallery-s7');
    const c={version:1,chain:11155111,account,collection,origin:site,epoch:'5',nonce:e.hexlify(e.randomBytes(32)),expires:Date.now()+120000};
    let verified=false;
    browser=await webkit.launch();
    const ctx=await browser.newContext();
    await ctx.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),role=url.origin===site?'profile':url.origin===signer?'signer':'gallery';
      assert([site,signer,gallery].includes(url.origin));
      if(req.method()==='GET'){
        const filename=url.pathname==='/'?'index.html':url.pathname.slice(1);
        return route.fulfill({path:path.join(tmp,role,'public',filename),contentType:filename.endsWith('.js')?'application/javascript':'text/html'});
      }
      const body=req.postDataJSON();
      function json(data,status=200){return route.fulfill({json:data,status});}
      if(role==='signer'){
        assert.equal(body.action,'status');
        return json({account,collection,session,siteOrigin:site,galleryOrigin:gallery,chain:11155111,epoch:'5',daily:account,portable:true});
      }
      if(url.pathname==='/config')return json({signerOrigin:signer,account,signerFragment:role==='gallery'?'/#gallery':'/#signin'});
      if(url.pathname==='/challenge'){c.origin=url.origin;c.nonce=e.hexlify(e.randomBytes(32));c.expires=Date.now()+120000;return json(c);}
      if(url.pathname==='/verify'){
        const digest=e.keccak256(e.AbiCoder.defaultAbiCoder().encode(['bytes32','uint256','address','uint256','uint8','bytes32'],
          [e.id('Phil.Genesis.Custody.Research.v2'),11155111,account,5,3,hash(c)]));
        verified=body.nonce===c.nonce&&mldsa.verify(pair.publicKey,e.getBytes(digest),e.getBytes(body.signature));
        return json({ok:verified},verified?200:401);
      }
      return verified?json({account,epoch:'5',name:'Original pilot name',holder:true}):json({error:'Sign in again.'},401);
    });
    const setup=await ctx.newPage();await setup.goto(signer);
    await setup.waitForFunction(()=>document.getElementById('out').textContent.includes('one-time setup'));
    const {pairingLink}=require('./pairing.cjs');
    await setup.goto(signer+'/#pair=incomplete');
    await setup.waitForFunction(()=>document.getElementById('out').textContent.includes('Incomplete setup link'));
    assert.equal(await setup.locator('#restore').isVisible(),false);
    const token='ab'.repeat(32),tunnel='https://pilot-test.trycloudflare.com';
    await setup.goto(pairingLink(signer,tunnel,token));
    await setup.waitForFunction(()=>document.getElementById('out').textContent.startsWith('Setup connected.'));
    assert.equal(await setup.evaluate(()=>sessionStorage.getItem('setupRelay')),tunnel+'/#'+token);
    assert.equal(new URL(setup.url()).hash,'');
    await setup.evaluate(async({seed,session,account})=>{
      const db=await new Promise((yes,no)=>{const r=indexedDB.open('phil-sprint3',1);r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error);});
      const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),iv=crypto.getRandomValues(new Uint8Array(12));
      const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new Uint8Array(seed));
      await new Promise((yes,no)=>{const tx=db.transaction('keys','readwrite'),s=tx.objectStore('keys');
        s.put(key,session+'/wrapper');s.put({iv,blob:account,cipher},session+'/daily');tx.oncomplete=yes;tx.onerror=no;});
      db.close();
    },{seed:[...seed],session,account});
    await setup.close();
    const page=await ctx.newPage();await page.goto(site);
    const opened=page.waitForEvent('popup');await page.click('#signin');const approval=await opened;
    await approval.locator('#consent').waitFor({state:'visible'});
    assert((await approval.locator('#requestOrigin').textContent()).includes(site));
    await approval.click('#approve');await page.waitForFunction(()=>document.getElementById('status').textContent==='Signed in.');
    assert(verified);assert.equal(await page.inputValue('#name'),'Original pilot name');
    await page.click('#holder');await page.waitForFunction(()=>document.getElementById('status').textContent==='Current Phil holder.');
    await approval.close();
    verified=false;
    await page.goto(gallery);
    const galleryPopup=page.waitForEvent('popup');
    await page.click('#signin');const gallerySigner=await galleryPopup;
    await gallerySigner.locator('#consent').waitFor({state:'visible'});
    assert((await gallerySigner.locator('#requestOrigin').textContent()).includes(gallery));
    await gallerySigner.click('#approve');
    await page.waitForFunction(()=>document.getElementById('status').textContent==='Signed in.');
    assert(verified);
    console.log('Gallery WebKit sign-in passed using the existing signer and a gallery-bound ML-DSA proof.');
    console.log('WebKit profile bookmark and separate signer approved a verified ML-DSA proof without a Mac relay.');
  }finally{await browser?.close();fs.rmSync(tmp,{recursive:true,force:true});}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
