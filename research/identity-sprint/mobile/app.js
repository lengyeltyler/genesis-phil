import pairing from '../hosted/pairing.cjs';
import siteHash from '../signin/challenge.cjs';
import {ml_dsa44 as mldsa} from 'phil-signer';
import {AbiCoder,keccak256,id,getBytes,hexlify} from 'ethers';
const $=selector=>document.getElementById(selector);
const text=m=>{$('out').textContent=m;};
const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
const enc=new TextEncoder(), dec=new TextDecoder();
const abi=AbiCoder.defaultAbiCoder();
const hash=(types,values)=>keccak256(abi.encode(types,values));
const domain=id('Phil.Genesis.Custody.Research.v2');
const hosted=typeof PHIL_HOSTED!=='undefined' && PHIL_HOSTED;
const pilot='0xB72463075E78be6d4498Fb9835BBA83EdF2326b0';
let relay;
const galleryLogin=hosted && location.hash==='#gallery';
let rotationPair=false;
function audience(s){return galleryLogin?s.galleryOrigin:s.siteOrigin;}
function readHostedPair(){
  const fragment=location.hash.slice(1);
  if(fragment.startsWith('rotate=')){
    sessionStorage.setItem('rotationRelay',pairing.parsePair('pair='+fragment.slice(7)));
    sessionStorage.removeItem('setupRelay');
  }
  if(fragment.startsWith('pair=')){
    sessionStorage.removeItem('rotationRelay');
    sessionStorage.removeItem('setupRelay');
    sessionStorage.setItem('setupRelay',pairing.parsePair(fragment));
  }
  rotationPair=Boolean(sessionStorage.getItem('rotationRelay'));
  relay=sessionStorage.getItem('rotationRelay')||sessionStorage.getItem('setupRelay');
  history.replaceState(null,'','/');
}
const secret=hosted?null:location.hash.slice(1) || sessionStorage.getItem('pair');
if(secret){sessionStorage.setItem('pair',secret);history.replaceState(null,'','/');}
// A rescan on the same Safari tab may be a fragment-only navigation.
window.addEventListener('hashchange',()=>{if(location.hash.length>1)location.reload();});
let state,stage,db,blobUrl;
let target=hosted?pilot:localStorage.getItem('phil4.account');
function selectTarget(address){target=address;localStorage.setItem('phil4.account',address);}
function key(seed){return mldsa.keygen(seed);}
function sign(seed,digest){const pair=key(seed);try{return hexlify(mldsa.sign(pair.secretKey,getBytes(digest)));}finally{pair.secretKey.fill(0);}}
function pub(seed){const pair=key(seed);pair.secretKey.fill(0);return hexlify(pair.publicKey);}
async function api(action,data={}) {
  const setup=hosted && !['status','check-keys','check-daily'].includes(action);
  if(setup&&!relay)throw Error('Open the Mac setup QR to restore this signer.');
  const url=setup?new URL(relay):null;
  const r=await fetch(url?url.origin+'/api':'/api',{method:'POST',credentials:setup?'omit':'same-origin',
    headers:{...(!hosted||setup?{authorization:'Bearer '+(url?url.hash.slice(1):secret)}:{}),'content-type':'application/json'},
    body:JSON.stringify({action,target,...data})});
  if(!r.ok){const message=await r.text();throw Error(message.slice(0,350));}return r.json();
}
async function storage() {
  return new Promise((ok,fail)=>{const req=indexedDB.open('phil-sprint3',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('keys');req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error);});
}
async function local(name,value) {
  return new Promise((ok,fail)=>{const tx=db.transaction('keys',value===undefined?'readonly':'readwrite');
    const store=tx.objectStore('keys'), k=state.session+'/'+name;
    const req=value===undefined?store.get(k):store.put(value,k);
    tx.oncomplete=()=>ok(req.result);tx.onerror=()=>fail(tx.error);tx.onabort=()=>fail(tx.error);});
}
async function remember(seed,blob,recoveryBlob) {
  let wrapping=await local('wrapper');
  if(!wrapping){wrapping=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);await local('wrapper',wrapping);}
  const iv=bytes(12);
  await local('pendingDaily',{blob,recoveryBlob,iv,cipher:await crypto.subtle.encrypt({name:'AES-GCM',iv},wrapping,seed)});
}
async function daily() {
  const value=await local('daily');if(!value)throw Error('This device has no daily key.');
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:value.iv},await local('wrapper'),value.cipher));
}
async function passwordKey(pass,salt) {
  const input=await crypto.subtle.importKey('raw',enc.encode(pass),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt},input,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function backup(seed,pass) {
  const salt=bytes(16),iv=bytes(12);
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(state.session)},await passwordKey(pass,salt),seed);
  return {format:state.portable?'Phil-Sepolia-Backup-2':'Phil-Test-Backup-1',session:state.session,salt:hexlify(salt),iv:hexlify(iv),cipher:hexlify(new Uint8Array(cipher))};
}
async function unlock(input,pass) {
  const file=input.files[0];if(!file || file.size>4096)throw Error('Choose a Phil test backup file.');
  const data=JSON.parse(await file.text());
  const portable=state.portable && data.format==='Phil-Sepolia-Backup-2' &&
    typeof data.session==='string' && data.session.startsWith(state.scope) && /^0x[0-9a-fA-F]{40}$/.test(data.session.slice(state.scope.length));
  if(state.portable?!portable:(data.format!=='Phil-Test-Backup-1' || data.session!==state.session))throw Error('This backup belongs to a different network or rehearsal.');
  if(!/^0x[0-9a-f]{32}$/.test(data.salt)||!/^0x[0-9a-f]{24}$/.test(data.iv)||!/^0x[0-9a-f]{96}$/.test(data.cipher))throw Error('Invalid backup file.');
  let seed;
  try{seed=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:getBytes(data.iv),additionalData:enc.encode(data.session)},
    await passwordKey(pass,getBytes(data.salt)),getBytes(data.cipher)));}catch{throw Error('Backup could not be opened. Check the file and its password.');}
  if(hosted && data.session!==state.session)throw Error('Choose the current backup for this pilot account.');
  if(portable && data.session!==state.session) {
    if(input===$('confirmFile'))throw Error('Choose the backup for the account being activated.');
    selectTarget(data.session.slice(state.scope.length));await refresh();
  }
  return seed;
}
async function refresh() {
  state=await api('status');
  const pending=await local('pendingDaily');
  if(pending && pending.blob===state.daily) await local('daily',pending);
  const stored=await local('daily');
  const has=hosted?Boolean(stored && stored.blob===state.daily):Boolean(stored);
  $('status').textContent=state.account?`Phil #${state.token} · key epoch ${state.epoch} · account ${state.account}`:'Ready for iPhone setup.';
  $('new').hidden=Boolean(state.account);$('restore').hidden=state.portable?false:!state.account || has;
  $('external').hidden=!state.siteOrigin || !state.account || !has;
  $('actions').hidden=!state.account || !has;$('check').hidden=!state.account;
  if(hosted){
    $('recover').textContent=pending && pending.blob!==state.daily?'Resume saved replacement':'Prepare replacement keys';
    $('rotateDaily').hidden=!has||!rotationPair;
    $('restore').hidden=!relay||rotationPair;$('new').hidden=$('actions').hidden=$('check').hidden=true;
    $('external').hidden=!has;
  }
}
function actionDigest(s,action,payload,deadline) {
  return hash(['bytes32','uint256','address','address','uint256','uint256','uint8','bytes32','uint256'],
    [domain,s.chain,s.account,s.collection,s.epoch,s.nonce,action,payload,deadline]);
}
async function proof(purpose,seed) {
  const c=await api('challenge',{purpose}),s=c.state;
  if(s.session!==state.session || s.account!==state.account)throw Error('Account changed.');
  const digest=purpose==='transfer'?actionDigest(s,0,hash(['uint256','address'],[s.token,s.v1]),c.deadline):
    hash(['bytes32','uint256','address','uint256','uint8','bytes32'],[domain,s.chain,s.account,s.epoch,purpose==='login'?3:5,c.challenge]);
  if(digest!==c.digest)throw Error('Challenge fields differ.');
  return (await api('prove',{challenge:c.challenge,sig:sign(seed,digest)})).ok;
}
async function begin(old) {
  stage={daily:bytes(32),recovery:bytes(32),old};
  if(state.portable && !old){
    const plan=await api('preview',{daily:pub(stage.daily),recovery:pub(stage.recovery)});
    selectTarget(plan.target);await refresh();
  }
  $('save').hidden=false;$('download').hidden=true;$('confirmFile').value='';$('password').value='';
  text('Choose a new test password. Save the file, then select it below.');
}
function on(name,fn) {
  $(name).onclick=async()=>{document.querySelectorAll('button').forEach(b=>b.disabled=true);
    try{await fn();}catch(err){text(err.message);}finally{document.querySelectorAll('button').forEach(b=>b.disabled=false);}};
}
on('setup',()=>begin(null));
on('recover',async()=>{const old=await unlock($('oldFile'),$('oldPass').value);
  if(!await proof('backup',old))throw Error('Old backup rejected. Current keys are unchanged.');
  const pending=hosted && await local('pendingDaily');
  if(pending && pending.blob!==state.daily){
    const dailySeed=new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:pending.iv},await local('wrapper'),pending.cipher));
    stage={daily:dailySeed,old,resume:pending.blob,expectedRecovery:pending.recoveryBlob};
    $('password').parentElement.firstChild.textContent='Saved replacement backup password';
    $('save').hidden=false;$('encrypt').hidden=true;$('download').hidden=true;
    $('save').querySelector('h2').textContent='Resume saved replacement';
    $('password').value='';$('confirmFile').value='';
    text('Enter the password for the replacement backup you already saved and select that file below.');
    return;
  }
  await begin(old);});
on('encrypt',async()=>{
  const pass=$('password').value;if(pass.length<16)throw Error('Use at least 16 characters.');
  const data=await backup(stage.recovery,pass);
  if(blobUrl)URL.revokeObjectURL(blobUrl);
  blobUrl=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
  const link=$('download');link.href=blobUrl;link.download='Phil-Test-'+(stage.old?'Replacement':'Original')+'-'+(state.portable?target:state.session.slice(0,8))+'.json';
  link.hidden=false;text('Tap Download backup, save it in Files, then choose that file below.');
});
on('activate',async()=>{
  const restored=await unlock($('confirmFile'),$('password').value);
  if(!stage.resume && pub(restored)!==pub(stage.recovery))throw Error('Choose the new backup for this device.');
  const dailyPub=pub(stage.daily),recoveryPub=pub(restored);
  const p=await api('prepare',{kind:stage.old?'restore':'setup',daily:dailyPub,recovery:recoveryPub,reuseOnly:Boolean(stage.resume)}),s=p.state;
  if(stage.resume && p.daily!==stage.resume)throw Error('Saved daily key differs from the prepared key.');
  if(s.session!==state.session || s.account!==state.account || p.initial!==!stage.old)throw Error('Unexpected account or operation.');
  const digest=p.initial&&s.portable?hash(['string','uint256','address','address','address','address'],['Phil/Sprint4/Enroll',s.chain,s.collection,target,p.daily,p.recovery]):
    p.initial?hash(['string','string','address','address','address'],['Phil/Sprint3/Enroll',s.session,s.collection,p.daily,p.recovery]):
    actionDigest(s,4,hash(['address','bytes32','address','bytes32'],[p.daily,p.dailyHash,p.recovery,p.recoveryHash]),p.deadline);
  if(stage.expectedRecovery && stage.expectedRecovery!==p.recovery)throw Error('Choose the replacement file saved for this activation.');
  if(hosted){
    if(p.initial||s.account!==pilot||s.chain!==11155111||s.collection!==state.collection||s.epoch!==state.epoch||s.nonce!==state.nonce)throw Error('Setup state differs. Refresh and retry.');
    const check=hexlify(bytes(32));
    await api('check-keys',{daily:p.daily,recovery:p.recovery,digest:check,d:sign(stage.daily,check),r:sign(restored,check)});
  }
  if(digest!==p.digest)throw Error('Replacement fields differ.');
  // Persist the new daily key first so a lost HTTP response cannot strand the device.
  await remember(stage.daily,p.daily,p.recovery);
  const data={id:p.id,d:sign(stage.daily,digest),r:sign(restored,digest)};
  if(stage.old)data.old=sign(stage.old,digest);
  let result;
  try{result=await api('commit',data);}
  catch(error){
    if(!s.portable)throw error;
    result=await api('status');
    if(result.daily!==p.daily || result.recovery!==p.recovery) throw Error('Replacement unconfirmed. Keep both backups. Relay response: '+error.message);
  }
  if(result.daily!==p.daily || result.recovery!==p.recovery)throw Error('Key readback differs.');
  stage.daily.fill(0);stage.recovery?.fill(0);stage.old?.fill(0);restored.fill(0);stage=null;
  $('save').hidden=true;$('password').value='';$('oldPass').value='';
  if(hosted){sessionStorage.removeItem('setupRelay');relay=null;}
  await refresh();text('Keys active. Record the account address, then test sign-in.');
});
let siteWindow,request;
function clearRequest(){request=null;$('consent').hidden=true;}
$('openSite').onclick=()=>{
  clearRequest();
  if(hosted){location.assign(state.siteOrigin);return;}
  if(siteWindow && !siteWindow.closed){siteWindow.focus();return;}
  siteWindow=window.open(state.siteOrigin+'/#'+state.account,'_blank');
};
window.addEventListener('message',event=>{
  if(event.source!==siteWindow || !state?.siteOrigin || event.origin!==audience(state) || event.data?.type!=='phil-request')return;
  const c=event.data.challenge;
  if(c?.origin!==event.origin || c.account!==state.account || c.collection!==state.collection ||
    c.epoch!==state.epoch || c.expires<=Date.now() || c.expires>Date.now()+130000)return;
  siteHash(c);
  request=c;$('requestOrigin').textContent='Sign in to '+event.origin+' with '+c.account+' on Sepolia?';
  $('consent').hidden=false;text('Review the requesting website before approving.');
});
$('cancel').onclick=()=>{clearRequest();text('Request cancelled.');};
on('approve',async()=>{
  const c=request;clearRequest();if(!c||Date.now()>=c.expires)throw Error('Request expired.');
  const s=await api('status');
  if(audience(s)!==c.origin || s.account!==c.account || s.epoch!==c.epoch)throw Error('The account changed. Request a fresh sign-in.');
  const digest=hash(['bytes32','uint256','address','uint256','uint8','bytes32'],[domain,s.chain,s.account,s.epoch,3,siteHash(c)]);
  siteWindow.postMessage({type:'phil-proof',nonce:c.nonce,signature:sign(await daily(),digest)},c.origin);
  text('Approved. Return to the profile site.');
});
on('rotateDaily',async()=>{
  if(!window.confirm('Publish a fresh daily key and rotate this Sepolia account? This spends test ETH.'))return;
  const old=await daily(),next=bytes(32);
  try{
    const p=await api('rotate-plan',{daily:pub(next)});
    if(p.state.account!==state.account || p.state.chain!==11155111)throw Error('Unexpected account');
    const digest=actionDigest(p.state,1,hash(['address','bytes32'],[p.next,p.codeHash]),p.deadline);
    if(digest!==p.digest)throw Error('Rotation fields differ.');
    if(hosted){
      const current=await api('status');
      if(p.state.collection!==current.collection||p.state.epoch!==current.epoch||p.state.nonce!==current.nonce||p.state.daily!==current.daily)throw Error('Account changed. Review the current epoch.');
      const check=hexlify(bytes(32));
      await api('check-daily',{daily:p.next,digest:check,d:sign(next,check)});
    }
    await remember(next,p.next);
    try{await api('rotate-submit',{id:p.id,old:sign(old,digest),accept:sign(next,digest)});}
    finally{clearRequest();await refresh();}
    if(state.daily!==p.next)throw Error('Read the confirmed epoch before retrying.');
    if(hosted){sessionStorage.removeItem('rotationRelay');rotationPair=false;relay=null;$('rotateDaily').hidden=true;}
    text('Daily key rotated. Return to the open site session.');
  }finally{old.fill(0);next.fill(0);}
});
on('login',async()=>text(await proof('login',await daily())?'Sign-in accepted.':'Sign-in rejected.'));
on('transfer',async()=>text(await proof('transfer',await daily())?'Transfer confirmed. Your test Phil was returned.':'Transfer rejected.'));
on('checkBackup',async()=>{const recovered=await unlock($('checkFile'),$('checkPass').value);
  try{text(await proof('backup',recovered)?'Backup accepted. It currently controls recovery.':'Backup rejected. It no longer controls recovery.');}
  finally{recovered.fill(0);$('checkPass').value='';}});
(async()=>{if(!crypto.subtle || (!hosted && !secret))throw Error('Open the complete pairing link in Safari.');
  if(hosted){text('Opening signer storage…');readHostedPair();}
  db=await storage();
  if(hosted)text('Checking your Sepolia account…');
  await refresh();
  if(hosted){
    if(opener){
      siteWindow=opener;
      if(!$('external').hidden)siteWindow.postMessage({type:'phil-ready'},audience(state));
    }
    if(rotationPair&&!opener){text('Rotation relay paired. Review the account and tap Rotate daily key when ready.');return;}
    text(relay?'Setup connected. Select your current recovery backup.':$('external').hidden?'This Safari signer needs one-time setup from the Mac.':'Signer ready.');
  }else text('Paired with your Mac.');})().catch(e=>text(e.message));
