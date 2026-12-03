const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const e = require('ethers');
const {build} = require('esbuild');
const QR = require('qrcode');
const {infrastructure} = require('../custody/build.cjs');
const {spawn} = require('node:child_process');
const crypto = require('node:crypto');
const id = () => crypto.randomBytes(32).toString('hex');
const abi=e.AbiCoder.defaultAbiCoder();
const hash=(types,values)=>e.keccak256(abi.encode(types,values));

async function start({runner,nft,v1Address,token,perform}) {
  const session=id();
  const {publish,createAccount,verifier}=await infrastructure(runner,nft.target);
  let account, proposal;
  const published=new Map(), challenges=new Map();
  const codehash=async addr=>e.keccak256(await runner.provider.getCode(addr));
  async function state() {
    return {session,collection:nft.target,token:String(token),v1:v1Address,chain:1,
      account:account?.target || null,epoch:account?String(await account.epoch()):'0',
      nonce:account?String(await account.nonce()):'0',owner:await nft.ownerOf(token),
      daily:account?await account.dailyKey():null,recovery:account?await account.recoveryKey():null};
  }
  async function blob(key) {
    if(!e.isHexString(key,1312)) throw Error('Invalid public key');
    if(!published.has(key)) published.set(key,await publish(Buffer.from(key.slice(2),'hex'),'mobile'));
    return published.get(key);
  }
  async function migrate() {
    if(await nft.ownerOf(token)===v1Address) await perform('transferPhil',[token,account.target]);
    if(await nft.ownerOf(token)!==account.target) throw Error('Migration incomplete');
  }
  async function route(body) {
    const {action}=body;
    if(action==='status') return state();
    if(action==='prepare') {
      const initial=body.kind==='setup';
      if(!initial && body.kind!=='restore') throw Error('Unknown action');
      if(initial===Boolean(account)) throw Error('Refresh the account state');
      const daily=await blob(body.daily), recovery=await blob(body.recovery);
      if(daily===recovery) throw Error('Use separate keys');
      const deadline=(await runner.provider.getBlock('latest')).timestamp+3600;
      proposal={id:id(),initial,daily,recovery,dailyHash:await codehash(daily),recoveryHash:await codehash(recovery),deadline};
      proposal.digest=initial ? hash(['string','string','address','address','address'],['Phil/Sprint3/Enroll',session,nft.target,daily,recovery])
        : await account.actionDigest(4,hash(['address','bytes32','address','bytes32'],
          [daily,proposal.dailyHash,recovery,proposal.recoveryHash]),deadline);
      return {...proposal,state:await state()};
    }
    if(action==='commit') {
      const p=proposal;
      if(!p || p.id!==body.id) throw Error('Prepare this operation again');
      if(p.initial) {
        if(!await verifier.verify(p.daily,p.digest,body.d) || !await verifier.verify(p.recovery,p.digest,body.r)) throw Error('Enrollment proof failed');
        if(!account) account=await createAccount(p.daily,p.recovery);
        await migrate();
      } else {
        const tx=await account.recoverPair(p.daily,p.recovery,p.deadline,body.old,body.d,body.r,{gasLimit:7500000});
        const receipt=await tx.wait();
        console.log('Pair replaced atomically. Gas:',receipt.gasUsed.toString());
      }
      proposal=null;
      console.log('Account',account.target,'epoch',String(await account.epoch()),'owner',await nft.ownerOf(token));
      return state();
    }
    if(!account) throw Error('Set up the iPhone first');
    if(action==='challenge') {
      const {purpose}=body;
      if(!['login','backup','transfer'].includes(purpose)) throw Error('Unknown proof');
      const challenge=e.hexlify(crypto.randomBytes(32)), expiry=Date.now()+120000;
      const deadline=(await runner.provider.getBlock('latest')).timestamp+300;
      for(const [key,item] of challenges) if(item.expiry<=Date.now()) challenges.delete(key);
      const digest=purpose==='login'?await account.loginDigest(challenge):purpose==='backup'?
        await account.recoveryDigest(challenge):await account.actionDigest(0,hash(['uint256','address'],[token,v1Address]),deadline);
      challenges.set(challenge,{purpose,expiry,deadline});
      return {challenge,digest,deadline,state:await state()};
    }
    if(action==='prove') {
      const c=challenges.get(body.challenge);
      challenges.delete(body.challenge);
      if(!c || c.expiry<=Date.now()) throw Error('Request a fresh challenge');
      let ok;
      if(c.purpose==='transfer') {
        try {await account.transfer.staticCall(token,v1Address,c.deadline,body.sig); }
        catch(error) {if(!e.isError(error,'CALL_EXCEPTION')) throw error; return {ok:false};}
        await (await account.transfer(token,v1Address,c.deadline,body.sig,{gasLimit:3500000})).wait();
        if(await nft.ownerOf(token)!==v1Address) throw Error('Recipient check failed');
        console.log('Transfer confirmed to',v1Address);
        await migrate(); // Return the disposable Phil so the next device can repeat the test.
        ok=true;
      } else ok=c.purpose==='login'?await account.validLogin(body.challenge,body.sig):await account.validRecovery(body.challenge,body.sig);
      console.log(c.purpose,ok?'accepted':'rejected','at epoch',String(await account.epoch()));
      return {ok};
    }
    throw Error('Unknown request');
  }
  return serve(route);
}

async function serve(route,portable=false,collection=null) {
  let site,siteOrigin;
  if(collection && process.env.PHIL_SITE==='1'){
    const {fork}=require('node:child_process');
    site=fork(require.resolve('../signin/site.cjs'),[],{env:{
      PATH:process.env.PATH,HOME:process.env.HOME,PHIL_SITE_COLLECTION:collection,
      PHIL_SITE_FIXTURE:process.env.PHIL_SITE_FIXTURE||'0',
      PHIL_SITE_DATA:process.env.PHIL_SITE_DATA||''
    }});
    siteOrigin=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{site.kill();reject(Error('Independent site did not start'));},60000);
      site.once('message',m=>{clearTimeout(timer);resolve(new URL(m.origin).origin);});
      site.once('exit',()=>{clearTimeout(timer);reject(Error('Independent site closed'));});
    });
  }
  const stable=process.env.PHIL_STABLE_SIGNER;
  if(stable && !/^https:\/\/phil-signer-s6\.[a-z0-9-]+\.workers\.dev$/.test(stable))throw Error('Unexpected hosted signer origin');
  const rotation=stable && process.env.PHIL_GALLERY==='1';
  const secret=id();
  let tunnel;
  const port=Number(process.env.PHIL_PORT || 8788);
  const base='http://127.0.0.1:'+port;
  const noble=path.resolve(process.env.PHIL_NOBLE_SRC,'src/ml-dsa.ts');
  const script=(await build({entryPoints:[path.join(__dirname,'app.js')],bundle:true,write:false,
    platform:'browser',target:'safari16.4',minify:true,
    alias:{'phil-signer':noble,'@noble/hashes':path.join(__dirname,'node_modules/@noble/hashes')}})).outputFiles[0].contents;
  let html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8');
  if(portable)html=html.replace('Phil recovery rehearsal</h1>','Phil on Ethereum Sepolia</h1>').replace('Disposable test Phil. Keep this Safari tab and the Mac launcher open.','Persistent test identity. Save your encrypted backup to recover after shutting down the relay.');
  let work=Promise.resolve();
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    function end(status,type,data) {res.writeHead(status,{'content-type':type});res.end(data);}
    try {
      if(stable && req.url==='/api' && req.headers.origin===stable){
        res.setHeader('Access-Control-Allow-Origin',stable);
        res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
        res.setHeader('Access-Control-Allow-Methods','POST');
        if(req.method==='OPTIONS')return end(204,'text/plain','');
      }
      if(stable && (req.url!=='/api'||req.headers.origin!==stable))return end(403,'text/plain','Use the hosted signer');
      if(req.method==='GET' && req.url==='/') return end(200,'text/html; charset=utf-8',html);
      if(req.method==='GET' && req.url==='/app.js') return end(200,'application/javascript',script);
      if(req.method!=='POST' || req.url!=='/api') return end(404,'text/plain','Missing');
      if(req.headers.authorization!=='Bearer '+secret) return end(403,'text/plain','Pair with the Mac link');
      let bytes=0; const chunks=[];
      for await(const chunk of req){bytes+=chunk.length;if(bytes>40000)return end(413,'text/plain','Request too large');chunks.push(chunk);}
      const data=JSON.parse(Buffer.concat(chunks));
      if(stable && (data.target!=='0xB72463075E78be6d4498Fb9835BBA83EdF2326b0' ||
        !(rotation?['rotate-plan','rotate-submit']:['challenge','prove','prepare','commit']).includes(data.action) ||
        (data.action==='prepare' && data.kind!=='restore') || (data.action==='challenge' && data.purpose!=='backup')))
        return end(403,'text/plain','Only pilot account recovery is enabled');
      const result=work.then(async()=>{
        const value=await route(data);
        return data.action==='status' && siteOrigin?{...value,siteOrigin}:value;
      }); work=result.catch(()=>{});
      end(200,'application/json',JSON.stringify(await result));
    } catch(error) {end(400,'application/json',JSON.stringify({error:error.shortMessage || error.message}));}
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(port,'127.0.0.1',ok));
  function ready(url) {if(site)site.send({signerOrigin:url});console.log('PAIR '+url+'/#'+secret);}
  if(process.env.PHIL_TUNNEL==='1') {
    tunnel=spawn('cloudflared',['tunnel','--url',base,'--no-autoupdate'],{stdio:['ignore','ignore','pipe']});
    let shown=false,pending='';
    tunnel.stderr.on('data',chunk=>{
      pending=(pending+chunk).slice(-10000);
      const match=pending.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com(?=\s|\|)/);
      if(match && !shown) {
        shown=true; const pairing=match[0]+'/#'+secret; const setupUrl=stable?require('../hosted/pairing.cjs').pairingLink(stable,match[0],secret):pairing;
        const url=rotation?setupUrl.replace('/#pair=','/#rotate='):setupUrl;
        QR.toString(url,{type:'terminal',small:true}).then(q=>console.log(q));
        if(rotation)console.log('Sprint 7 rotation QR ready. Use it only after saving both site profiles.');else if(stable)console.log('Sprint 6 setup QR ready. Scan on your iPad.');else ready(match[0]);
      }
    });
    tunnel.on('error',err=>{console.error(err.message);server.close();});
    tunnel.on('exit',()=>{console.log('Phone link closed. Restart the rehearsal for a new session.');server.close();});
    for(const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>{tunnel.kill();server.close();});
  } else ready(base);
}
module.exports={start,serve};
