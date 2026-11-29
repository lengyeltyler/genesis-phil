const $=id=>document.getElementById(id);
let signerOrigin,challenge;
const account=location.hash.slice(1);history.replaceState(null,'','/');
async function post(route,body={}){
  const r=await fetch(route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const data=await r.json();if(!r.ok){if(r.status===401)$('profile').hidden=true;throw Error(data.error);}return data;
}
function show(p){$('profile').hidden=false;$('identity').textContent=p.account+' · epoch '+p.epoch;$('name').value=p.name;}
const status=s=>{$('status').textContent=s;};
$('signin').onclick=async()=>{try{
  if(!opener||!signerOrigin)throw Error('Open this site from your Phil signer tab.');
  challenge=await post('/challenge',{account});opener.postMessage({type:'phil-request',challenge},signerOrigin);
  status('Switch to the Phil signer tab to review this request.');
}catch(e){status(e.message);}};
window.addEventListener('message',async event=>{
  if(event.origin!==signerOrigin||event.source!==opener||event.data?.type!=='phil-proof'||!challenge||event.data.nonce!==challenge.nonce)return;
  const nonce=challenge.nonce;challenge=null;
  try{await post('/verify',{nonce,signature:event.data.signature});show(await post('/profile'));status('Signed in.');}catch(e){status(e.message);}
});
$('save').onclick=async()=>{try{show(await post('/save',{name:$('name').value}));status('Profile saved.');}catch(e){status(e.message);}};
$('holder').onclick=async()=>{try{status((await post('/holder')).holder?'Current Phil holder.':'No current holding.');}catch(e){status(e.message);}};
(async()=>{try{signerOrigin=(await post('/config')).signerOrigin;show(await post('/profile'));status('Signed in.');}catch(e){status(e.message);}})();
