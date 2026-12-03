// Separate process; every chain operation is a read.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawn}=require('node:child_process');
const e=require('ethers');
const hash=require('./challenge.cjs');
const {connect}=require('../sepolia/network.cjs');
const random=()=>e.hexlify(e.randomBytes(32));
async function start(){
  const fixture=process.env.PHIL_SITE_FIXTURE==='1';
  const p=fixture?new e.JsonRpcProvider('http://127.0.0.1:18545',undefined,{cacheTimeout:-1}):await connect();
  if(BigInt(await p.send('eth_chainId',[]))!==11155111n)throw Error('Wrong chain');
  const collection=e.getAddress(process.env.PHIL_SITE_COLLECTION);
  const nft=new e.Contract(collection,['function ownerOf(uint256) view returns(address)'],p);
  let origin='http://127.0.0.1:8791',signerOrigin;
  const sessions=new Map(),requests=new Map(),profiles=new Map();
  const profileFile=path.join(process.env.PHIL_SITE_DATA||path.join(os.homedir(),'.phil-sprint5-site'),'profiles.json');
  if(fs.existsSync(profileFile))for(const entry of JSON.parse(fs.readFileSync(profileFile)))profiles.set(...entry);
  function save(account,name){profiles.set(account,name);fs.mkdirSync(path.dirname(profileFile),{recursive:true,mode:0o700});
    fs.writeFileSync(profileFile+'.tmp',JSON.stringify([...profiles]),{mode:0o600});fs.renameSync(profileFile+'.tmp',profileFile);}
  const contract=a=>new e.Contract(a,['function epoch() view returns(uint256)','function collection() view returns(address)',
    'function validLogin(bytes32,bytes) view returns(bool)'],p);
  const denied=()=>{throw Object.assign(Error('Sign in again with the current Phil key.'),{status:401});};
  const cookie=(req,name)=>(req.headers.cookie||'').split('; ').find(x=>x.startsWith(name+'='))?.slice(name.length+1);
  const setCookie=(name,value)=>name+'='+value+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=1800'+(fixture?'':'; Secure');
  const server=http.createServer(async(req,res)=>{
    function end(status,type,data){res.writeHead(status,{'content-type':type});res.end(data);}
    res.setHeader('cache-control','no-store');res.setHeader('referrer-policy','no-referrer');
    res.setHeader('content-security-policy',"default-src 'self'; script-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'");
    try{
      if(req.method==='GET' && ['/','/client.js'].includes(req.url)){
        const js=req.url==='/client.js';return end(200,js?'application/javascript':'text/html; charset=utf-8',fs.readFileSync(path.join(__dirname,js?'client.js':'index.html')));
      }
      if(req.method!=='POST'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return end(403,'text/plain','Origin or method rejected');
      let size=0,chunks=[];for await(const c of req){size+=c.length;if(size>10000)return end(413,'text/plain','Too large');chunks.push(c);}
      const b=JSON.parse(Buffer.concat(chunks)),now=Date.now();
      for(const map of [requests,sessions])for(const [id,v] of map)if(v.expires<=now)map.delete(id);
      let result;
      if(req.url==='/config'){result={signerOrigin};}
      else if(req.url==='/challenge'){
        const account=e.getAddress(b.account),a=contract(account),blockTag=await p.getBlockNumber();
        // This collection mints only via its custody factory; an issued token ID records enrollment.
        if(await nft.ownerOf(BigInt(account),{blockTag})===e.ZeroAddress || await a.collection({blockTag})!==collection)denied();
        const c={version:1,chain:11155111,account,collection,origin,nonce:random(),epoch:String(await a.epoch({blockTag})),expires:now+120000};
        const binding=random();requests.set(c.nonce,{c,binding,expires:c.expires});res.setHeader('set-cookie',setCookie('phil_request',binding));result=c;
      }else if(req.url==='/verify'){
        const entry=requests.get(b.nonce);if(!entry||cookie(req,'phil_request')!==entry.binding)denied();
        requests.delete(b.nonce);
        const c=entry.c,a=contract(c.account),blockTag=await p.getBlockNumber();
        if(!e.isHexString(b.signature,2420)||String(await a.epoch({blockTag}))!==c.epoch ||
          !await a.validLogin(hash(c),b.signature,{blockTag})||Date.now()>=c.expires)denied();
        const token=random();sessions.set(token,{account:c.account,epoch:c.epoch,expires:Date.now()+1800000});
        res.setHeader('set-cookie',setCookie('phil_session',token));result={ok:true};
      }else if(['/profile','/save','/holder'].includes(req.url)){
        const token=cookie(req,'phil_session'),s=sessions.get(token);if(!s)denied();
        const blockTag=await p.getBlockNumber();
        if(String(await contract(s.account).epoch({blockTag}))!==s.epoch || s.expires<=Date.now()){
          sessions.delete(token);denied();
        }
        if(req.url==='/save'){
          if(typeof b.name!=='string'||!b.name.trim()||b.name.length>64)throw Error('Use a name of 1–64 characters');
          save(s.account,b.name.trim());
        }
        result={account:s.account,name:profiles.get(s.account)||'',epoch:s.epoch};
        if(req.url==='/holder')result.holder=await nft.ownerOf(BigInt(s.account),{blockTag})===s.account;
      }else return end(404,'text/plain','Missing');
      end(200,'application/json',JSON.stringify(result));
    }catch(err){end(err.status||400,'application/json',JSON.stringify({error:err.status?err.message:'Request could not be verified.'}));}
  });
  await new Promise((resolve,reject)=>server.once('error',reject).listen(8791,'127.0.0.1',resolve));
  process.on('message',m=>{if(m.signerOrigin)signerOrigin=new URL(m.signerOrigin).origin;});
  let tunnel;
  if(!fixture){
    tunnel=spawn('cloudflared',['tunnel','--url',origin,'--no-autoupdate'],{stdio:['ignore','ignore','pipe']});
    let pending='',announced=false;
    tunnel.stderr.on('data',b=>{pending=(pending+b).slice(-10000);let m=pending.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=\s|\|)/);
      if(m&&!announced){announced=true;origin=m[0];process.send({origin});}});
    tunnel.on('error',err=>{console.error(err.message);process.exit(1);});tunnel.on('exit',()=>process.exit(1));
  }else process.send({origin});
  process.on('disconnect',()=>process.exit());process.on('exit',()=>tunnel?.kill());
}
start().catch(err=>{console.error(err.message);process.exit(1);});
