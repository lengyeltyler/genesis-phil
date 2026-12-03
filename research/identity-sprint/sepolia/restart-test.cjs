const {webkit}=require('../mobile/node_modules/playwright');
const e=require('ethers');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const cwd=path.resolve(__dirname,'..'), tmp=fs.mkdtempSync(path.join(os.tmpdir(),'phil-persistent-'));
let chain,relay,browser;
const pass='Disposable acceptance password';
async function stop(proc){if(proc && proc.exitCode===null && proc.signalCode===null){const gone=once(proc,'exit');proc.kill();await gone;}}
function boot(script,args,ready){
  const proc=spawn(process.execPath,[script,...args],{cwd,env:{...process.env,PHIL_PORT:'8789',PHIL_TUNNEL:'0',PHIL_SITE_FIXTURE:'1',PHIL_SITE_DATA:tmp},stdio:['ignore','pipe','inherit']});
  return {proc,ready:new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Startup timeout')),120000);
    proc.stdout.on('data',buf=>{const msg=buf.toString();const m=ready.exec(msg);if(m){clearTimeout(timer);resolve(m[1]||true);}});
    proc.once('exit',code=>{clearTimeout(timer);reject(Error('Process exited '+code));});
  })};
}
async function newRelay(){await stop(relay);const launch=boot('sepolia/fixture.cjs',[],/PAIR (http:\/\/[^\s]+)/);relay=launch.proc;return launch.ready;}
async function run(){
  const node=boot(require.resolve('hardhat/internal/cli/cli'),['node','--config','sepolia/fixture.config.cjs','--hostname','127.0.0.1','--port','18545'],/Started HTTP/);
  chain=node.proc;await node.ready;
  let url=await newRelay();browser=await webkit.launch();
  async function visit(ctx){const page=await ctx.newPage();await page.goto(url);await message(page,'Paired with your Mac.');return page;}
  const message=(page,s)=>page.waitForFunction(m=>document.querySelector('#out').textContent===m,s,{timeout:90000});
  async function backup(page,name){await page.fill('#password',pass);await page.click('#encrypt');let file=page.waitForEvent('download');
    await page.click('#download');const dest=path.join(tmp,name+'.json');await(await file).saveAs(dest);
    await page.setInputFiles('#confirmFile',dest);return dest;}
  const a=await browser.newContext(),b=await browser.newContext();
  const phone=await visit(a);await phone.click('#setup');const original=await backup(phone,'original');
  const meta=JSON.parse(fs.readFileSync(original));assert.equal(meta.format,'Phil-Sepolia-Backup-2');
  const addr=e.getAddress(meta.session.split('/').at(-1));await phone.click('#activate');
  await message(phone,'Keys active. Record the account address, then test sign-in.');
  await a.setOffline(true);url=await newRelay();const pad=await visit(b);
  await pad.setInputFiles('#oldFile',original);await pad.fill('#oldPass',pass);await pad.click('#recover');
  const replacement=await backup(pad,'replacement');
  assert.equal(JSON.parse(fs.readFileSync(replacement)).session,meta.session);
  // Let the relay receive the mined transaction, then close the tab before delivering the HTTP response.
  let mined;const submitted=new Promise(resolve=>mined=resolve);
  await pad.route('**/api',async route=>{
    if(route.request().postDataJSON().action!=='commit')return route.continue();
    const response=await route.fetch({timeout:90000});assert.equal(response.status(),200);
    mined();await route.abort().catch(()=>{});
  });
  await pad.click('#activate');await Promise.race([submitted,new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('Commit not observed')),90000);t.unref();})]);
  await pad.close();url=await newRelay();
  const resumed=await visit(b),status=await resumed.locator('#status').textContent();assert(status.includes(addr)&&status.includes('epoch 2'));
  await resumed.click('#login');await message(resumed,'Sign-in accepted.');
  await resumed.click('#transfer');await message(resumed,'Transfer confirmed. Your test Phil was returned.');
  for(const [file,outcome] of [[original,'Backup rejected. It no longer controls recovery.'],[replacement,'Backup accepted. It currently controls recovery.']]){
    await resumed.setInputFiles('#checkFile',file);await resumed.fill('#checkPass',pass);await resumed.click('#checkBackup');await message(resumed,outcome);
  }
  await a.setOffline(false);await phone.close();const oldPhone=await visit(a);await oldPhone.click('#login');await message(oldPhone,'Sign-in rejected.');
  if(process.env.PHIL_SITE==='1')await require('../signin/browser-test.cjs')(resumed,addr);
  console.log('PORTABLE BACKUP PASSED: separate chain process, fresh relay twice, file-only restoration, lost confirmation, preserved account, retired keys rejected');
}
run().catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();await stop(relay);await stop(chain);fs.rmSync(tmp,{recursive:true,force:true});});
