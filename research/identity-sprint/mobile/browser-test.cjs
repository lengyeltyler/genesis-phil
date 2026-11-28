// Two independent WebKit storage profiles, a real downloaded backup and actual EVM receipts.
const {webkit}=require('playwright');
const {spawn}=require('node:child_process');
const os=require('node:os'), fs=require('node:fs'), path=require('node:path');
const assert=require('node:assert/strict');
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'phil-device-test-'));
const base=path.resolve(__dirname,'..');
const password='Disposable test phrase only';
let child, browser;
async function main() {
  child=spawn(process.execPath,['demo.cjs'],{cwd:base,env:{...process.env,PHIL_MOBILE:'1',PHIL_TUNNEL:'0'},stdio:['ignore','pipe','inherit']});
  const url=await new Promise((ok,fail)=>{
    const timeout=setTimeout(()=>fail(Error('Pairing timed out')),150000);
    child.once('exit',code=>{clearTimeout(timeout);fail(Error('Mac relay exited '+code));});
    child.stdout.on('data',buf=>{const line=buf.toString();const match=line.match(/PAIR (http:\/\/[^\s]+)/);
      if(match){clearTimeout(timeout);ok(match[1]);}else process.stdout.write(line);});
  });
  browser=await webkit.launch();
  const phone=await browser.newContext({acceptDownloads:true}),pad=await browser.newContext({acceptDownloads:true});
  async function open(context) {const page=await context.newPage();await page.goto(url);await expectText(page,'Paired with your Mac.');return page;}
  async function expectText(page,message) {
    await page.waitForFunction(m=>document.querySelector('#out').textContent===m,message,{timeout:90000});
  }
  async function activate(page,name) {
    await page.fill('#password',password);await page.click('#encrypt');
    const dl=page.waitForEvent('download');await page.click('#download');
    const file=path.join(temp,name+'.json');await (await dl).saveAs(file);
    await page.setInputFiles('#confirmFile',file);await page.click('#activate');
    await expectText(page,'Keys active. Record the account address, then test sign-in.');return file;
  }
  let first=await open(phone);await first.click('#setup');const old=await activate(first,'original');
  await first.click('#login');await expectText(first,'Sign-in accepted.');
  const account=(await first.locator('#status').textContent()).match(/0x[a-fA-F0-9]{40}/)[0];
  await first.close();await phone.setOffline(true);
  const second=await open(pad);await second.setInputFiles('#oldFile',old);
  await second.fill('#oldPass','wrong');await second.click('#recover');await expectText(second,'Backup could not be opened. Check the file and its password.');
  await second.fill('#oldPass',password);await second.click('#recover');const replacement=await activate(second,'replacement');
  assert((await second.locator('#status').textContent()).includes(account));
  assert((await second.locator('#status').textContent()).includes('epoch 2'));
  await second.click('#login');await expectText(second,'Sign-in accepted.');
  await second.click('#transfer');await expectText(second,'Transfer confirmed. Your test Phil was returned.');
  await phone.setOffline(false);first=await open(phone);
  await first.click('#login');await expectText(first,'Sign-in rejected.');
  await first.click('#transfer');await expectText(first,'Transfer rejected.');
  for(const [file,expected] of [[old,'Backup rejected. It no longer controls recovery.'],[replacement,'Backup accepted. It currently controls recovery.']]){
    await second.setInputFiles('#checkFile',file);await second.fill('#checkPass',password);await second.click('#checkBackup');await expectText(second,expected);
  }
  const third=await open(await browser.newContext());await third.setInputFiles('#oldFile',old);
  await third.fill('#oldPass',password);await third.click('#recover');await expectText(third,'Old backup rejected. Current keys are unchanged.');
  console.log('WEBKIT RECOVERY PASSED: encrypted file import, wrong password, original profile offline, same account, new transfer, old daily and recovery rejected.');
}
main().catch(err=>{console.error(err);process.exitCode=1;}).finally(async()=>{
  if(child)child.kill();if(browser)await browser.close();fs.rmSync(temp,{recursive:true,force:true});
});
