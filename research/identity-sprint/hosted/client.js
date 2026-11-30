const el=id=>document.getElementById(id);
let config,signerWindow,challenge;
async function post(route,body={}){
  const res=await fetch(route,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const data=await res.json();if(!res.ok){if(res.status===401)el('profile').hidden=true;throw Error(data.error);}return data;
}
function show(p){el('profile').hidden=false;el('identity').textContent=p.account+' · epoch '+p.epoch;el('name').value=p.name;}
const status=s=>el('status').textContent=s;
el('signin').disabled=true;
el('signin').onclick=()=>{
  challenge=null;signerWindow=window.open(config.signerOrigin+(config.signerFragment||'/#signin'),config.signerFragment?'phil-gallery-signer':'phil-sprint6-signer');
  if(signerWindow)signerWindow.focus();status(signerWindow?'Review the request in the signer tab.':'Allow Safari to open the signer and tap again.');
};
window.addEventListener('message',async e=>{
  if(!config||!signerWindow||e.source!==signerWindow||e.origin!==config.signerOrigin)return;
  try{
    if(e.data?.type==='phil-ready'){
      challenge=await post('/challenge');signerWindow.postMessage({type:'phil-request',challenge},config.signerOrigin);
    }else if(e.data?.type==='phil-proof'&&challenge&&e.data.nonce===challenge.nonce){
      const nonce=challenge.nonce;challenge=null;await post('/verify',{nonce,signature:e.data.signature});
      show(await post('/profile'));status('Signed in.');
    }
  }catch(error){status(error.message);}
});
el('save').onclick=async()=>{try{show(await post('/save',{name:el('name').value}));status('Profile saved.');}catch(e){status(e.message);}};
el('holder').onclick=async()=>{try{status((await post('/holder')).holder?'Current Phil holder.':'No current holding.');}catch(e){status(e.message);}};
(async()=>{try{config=await post('/config');el('signin').disabled=false;show(await post('/profile'));status('Signed in.');}catch(e){status(e.message);}})();
