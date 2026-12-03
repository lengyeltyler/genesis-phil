import {Interface,hexlify,isHexString} from 'ethers';
import galleryRequest from '../gallery/verify.js';
import settings from './settings.cjs';
import challengeHash from '../signin/challenge.cjs';
const {account,collection}=settings;
const abi=new Interface(['function epoch() view returns(uint256)','function collection() view returns(address)',
  'function ownerOf(uint256) view returns(address)','function validLogin(bytes32,bytes) view returns(bool)',
  'function dailyKey() view returns(address)','function recoveryKey() view returns(address)','function nonce() view returns(uint256)',
  'function verifier() view returns(address)','function verify(address,bytes,bytes) view returns(bool)']);
const random=()=>hexlify(crypto.getRandomValues(new Uint8Array(32)));
function reject(status,message){throw Object.assign(Error(message),{status});}
const denied=()=>reject(401,'Sign in with the current Phil key.');
async function snapshot(){
  for(const url of ['https://ethereum-sepolia-rpc.publicnode.com','https://sepolia.drpc.org']){
    const rpc=async(method,params)=>{
      const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(12000)});
      const data=await res.json();if(!res.ok||data.error||!data.result)throw Error('RPC unavailable');return data.result;
    };
    try{
      if(BigInt(await rpc('eth_chainId',[]))!==11155111n)continue;
      const block=await rpc('eth_blockNumber',[]);
      const read=async(to,name,...args)=>abi.decodeFunctionResult(name,await rpc('eth_call',[{to,data:abi.encodeFunctionData(name,args)},block]))[0];
      if(await read(account,'collection')!==collection)continue;
      return {read,epoch:String(await read(account,'epoch'))};
    }catch{}
  }
  reject(503,'Sepolia is unavailable. Try again shortly.');
}
function cookie(req,key){return (req.headers.get('cookie')||'').split('; ').find(v=>v.startsWith('__Host-'+key+'='))?.split('=')[1]||'';}
function setCookie(key,value,age){return '__Host-'+key+'='+value+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age;}
export default {async fetch(req,env){
  const url=new URL(req.url), headers=new Headers({'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
  const signer=env.ROLE==='signer';
  const gallery=env.ROLE==='gallery';
  const expected=gallery?settings.gallery:signer?settings.signer:settings.profile;
  if(!new RegExp('^'+expected+'\\.[a-z0-9-]+\\.workers\\.dev$').test(url.hostname))return new Response('Unknown host',{status:404});
  const peer=url.origin.replace('://'+expected+'.','://'+(signer?settings.profile:settings.signer)+'.');
  headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self'; connect-src 'self'"+(signer?" https://*.trycloudflare.com":"")+"; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'");
  const json=(value,status=200)=>{headers.set('Content-Type','application/json');return new Response(JSON.stringify(value),{status,headers});};
  try{
    if(req.method==='GET'&&['/',signer?'/app.js':'/client.js'].includes(url.pathname)){
      const asset=await env.ASSETS.fetch(req);headers.set('Content-Type',asset.headers.get('Content-Type')||'text/plain');
      return new Response(asset.body,{status:asset.status,headers});
    }
    if(req.method!=='POST'||req.headers.get('origin')!==url.origin||req.headers.get('content-type')!=='application/json')reject(403,'Request origin rejected.');
    const reader=req.body?.getReader();let size=0,chunks=[];if(!reader)reject(400,'Missing request.');
    while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>12000){await reader.cancel();reject(413,'Request too large.');}chunks.push(value);}
    const b=JSON.parse(await new Blob(chunks).text()),path=url.pathname;
    if(!signer&&path==='/config')return json({signerOrigin:peer,account,...(gallery?{signerFragment:'/#gallery'}:{})});
    if(gallery)return await galleryRequest({path,body:b,origin:url.origin,db:env.DB,snapshot,
      cookie:key=>cookie(req,key),setCookie:(key,value,age)=>headers.set('Set-Cookie',setCookie(key,value,age)),json,reject});
    if(signer){
      if(path!=='/api'||!['status','check-keys','check-daily'].includes(b.action))reject(404,'Unknown operation.');
      const {read,epoch}=await snapshot();
      if(b.action==='check-keys'||b.action==='check-daily'){ 
        const verifier=await read(collection,'verifier');
        for(const [key,sig] of (b.action==='check-daily'?[[b.daily,b.d]]:[[b.daily,b.d],[b.recovery,b.r]]))
          if(!isHexString(sig,2420)||!await read(verifier,'verify',key,b.digest,sig))reject(400,'Published key differs from this device.');
        return json({ok:true});
      }
      const scope='eip155:11155111/'+collection+'/';
      return json({account,collection,scope,session:scope+account,chain:11155111,portable:true,token:String(BigInt(account)),epoch,
        siteOrigin:peer,galleryOrigin:url.origin.replace('://'+settings.signer+'.','://'+settings.gallery+'.'),daily:await read(account,'dailyKey'),recovery:await read(account,'recoveryKey'),nonce:String(await read(account,'nonce'))});
    }
    const sql=(query,...params)=>env.DB.prepare(query).bind(...params);
    const now=Date.now();
    const challenge=(nonce,epoch,expires)=>({version:1,chain:11155111,account,collection,origin:url.origin,nonce,epoch,expires});
    if(path==='/challenge'){
      const {epoch,read}=await snapshot();await read(collection,'ownerOf',BigInt(account));
      const c=challenge(random(),epoch,now+120000),binding=random();
      await env.DB.batch([sql('DELETE FROM challenges WHERE expires<=?',now),sql('DELETE FROM sessions WHERE expires<=?',now),
        sql('INSERT INTO challenges VALUES(?,?,?,?)',c.nonce,binding,epoch,c.expires)]);
      headers.set('Set-Cookie',setCookie('phil_request',binding,120));return json(c);
    }
    if(path==='/verify'){
      if(!isHexString(b.nonce,32)||!isHexString(b.signature,2420))denied();
      const entry=await sql('DELETE FROM challenges WHERE nonce=? AND binding=? AND expires>? RETURNING epoch,expires',b.nonce,cookie(req,'phil_request'),now).first();
      if(!entry)denied();
      const {epoch,read}=await snapshot();
      if(epoch!==entry.epoch||!await read(account,'validLogin',challengeHash(challenge(b.nonce,epoch,entry.expires)),b.signature)||Date.now()>=entry.expires)denied();
      const token=random();await sql('INSERT INTO sessions VALUES(?,?,?)',token,epoch,Date.now()+1800000).run();
      headers.set('Set-Cookie',setCookie('phil_session',token,1800));return json({ok:true});
    }
    if(!['/profile','/save','/holder'].includes(path))reject(404,'Unknown operation.');
    const s=await sql('SELECT epoch,expires FROM sessions WHERE token=? AND expires>?',cookie(req,'phil_session'),now).first();if(!s)denied();
    const {epoch,read}=await snapshot();if(epoch!==s.epoch||Date.now()>=s.expires)denied();
    if(path==='/save'){
      if(typeof b.name!=='string'||!b.name.trim()||b.name.length>64)reject(400,'Use a name of 1–64 characters.');
      await sql('INSERT INTO profiles VALUES(?,?) ON CONFLICT(account) DO UPDATE SET name=excluded.name',account,b.name.trim()).run();
    }
    const row=await sql('SELECT name FROM profiles WHERE account=?',account).first();
    return json({account,epoch,name:row?.name||'',holder:path==='/holder'?await read(collection,'ownerOf',BigInt(account))===account:undefined});
  }catch(e){return json({error:e.status?e.message:'Request could not be verified.'},e.status||400);}
}};
