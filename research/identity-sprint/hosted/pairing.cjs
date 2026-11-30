// Keep both pieces in one URL fragment so cameras only see a single HTTPS address.
const label='[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const current=new RegExp('^pair=('+label+')\\.([0-9a-f]{64})$');
const legacy=new RegExp('^pair=https://('+label+')\\.trycloudflare\\.com/#([0-9a-f]{64})$');
function parsePair(fragment){
  let match=current.exec(fragment);
  if(!match){
    try{match=legacy.exec(decodeURIComponent(fragment));}catch{}
  }
  if(!match)throw Error('Incomplete setup link. Scan the latest QR from your Mac.');
  return 'https://'+match[1]+'.trycloudflare.com/#'+match[2];
}
function pairingLink(signer,tunnel,token){
  const fragment='pair='+new URL(tunnel).hostname.split('.')[0]+'.'+token;
  if(parsePair(fragment)!==tunnel+'/#'+token)throw Error('Unexpected setup tunnel');
  return signer+'/#'+fragment;
}
module.exports={parsePair,pairingLink};
