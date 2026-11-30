// Exercise the deployed request handlers with SQLite and deterministic Sepolia RPC responses.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {DatabaseSync}=require('node:sqlite'),{Interface}=require('ethers');
const build=require('./build.cjs'),settings=require('./settings.cjs'),hash=require('../signin/challenge.cjs');
async function test(){
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'phil-hosted-test-'));
  try{
    await build(tmp,process.env.PHIL_NOBLE_SRC);
    const service=(await import(path.join(tmp,'profile/worker.mjs'))).default;
    const db=new DatabaseSync(path.join(tmp,'db'));db.exec(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'));
    const wrap=db=>({prepare(q){return {bind(...a){const st=db.prepare(q);return {first:()=>st.get(...a),run:()=>st.run(...a)};}};},batch:async a=>a.map(s=>s.run())});
    const galleryDb=new DatabaseSync(':memory:');galleryDb.exec(fs.readFileSync(path.join(__dirname,'../gallery/schema.sql'),'utf8'));
    const DB=wrap(db),galleryDB=wrap(galleryDb);
    const origin='https://phil-profile-s6.pilot.workers.dev', signer=origin.replace('profile','signer');
    const gallery=origin.replace('profile-s6','gallery-s7');
    const {account,collection}=settings;
    const abi=new Interface(['function epoch() returns(uint256)','function collection() returns(address)','function ownerOf(uint256) returns(address)',
      'function validLogin(bytes32,bytes) returns(bool)','function nonce() returns(uint256)','function dailyKey() returns(address)','function recoveryKey() returns(address)']);
    let epoch=4n,expected;const signature='0x'+'ac'.repeat(2420);
    global.fetch=async(url,req)=>{
      const {method,params}=JSON.parse(req.body);let result;
      if(method==='eth_chainId')result='0xaa36a7';else if(method==='eth_blockNumber')result='0x10';
      else{assert.equal(method,'eth_call');const call=abi.parseTransaction(params[0]);
        const values={epoch,collection,ownerOf:account,nonce:1n,dailyKey:account,recoveryKey:collection,
          validLogin:call.name==='validLogin'&&call.args[0]===expected&&call.args[1]===signature};
        result=abi.encodeFunctionResult(call.name,[values[call.name]]);
      }
      return Response.json({result});
    };
    function post(route,body={},cookie='',host=origin,requestOrigin=host){
      return service.fetch(new Request(host+route,{method:'POST',headers:{origin:requestOrigin,'content-type':'application/json',cookie},body:JSON.stringify(body)}),
        {ROLE:host===signer?'signer':host===gallery?'gallery':'profile',DB:host===gallery?galleryDB:DB});
    }
    async function login(host=origin){
      const req=await post('/challenge',{},'',host);assert.equal(req.status,200);
      const binding=req.headers.get('set-cookie').split(';')[0],c=await req.json();expected=hash(c);
      const payload={nonce:c.nonce,signature};
      assert.equal((await post('/verify',payload,'',host)).status,401);
      assert.equal((await post('/verify',payload,binding,host===origin?gallery:origin)).status,401);
      const res=await post('/verify',payload,binding,host);assert.equal(res.status,200);
      assert.equal((await post('/verify',payload,binding,host)).status,401);
      return res.headers.get('set-cookie').split(';')[0];
    }
    assert.equal((await post('/config',{},'',origin,signer)).status,403);
    assert.equal((await (await post('/api',{action:'status'},'',signer)).json()).siteOrigin,origin);
    const token=await login();
    assert.equal((await (await post('/save',{name:'Persistent name'},token)).json()).name,'Persistent name');
    assert.equal((await (await post('/holder',{},token)).json()).holder,true);
    const galleryToken=await login(gallery);
    assert.equal((await (await post('/profile',{},galleryToken,gallery)).json()).name,'');
    assert.equal((await post('/profile',{},token,gallery)).status,401);
    assert.equal((await post('/profile',{},galleryToken,origin)).status,401);
    assert.equal((await (await post('/save',{name:'Gallery visitor'},galleryToken,gallery)).json()).name,'Gallery visitor');
    assert.equal((await (await post('/holder',{},galleryToken,gallery)).json()).holder,true);
    epoch++;
    assert.equal((await post('/save',{name:'Stale edit'},galleryToken,gallery)).status,401);
    assert.equal((await post('/save',{name:'Stale edit'},token,origin)).status,401);
    assert.equal((await (await post('/profile',{},await login(gallery),gallery)).json()).name,'Gallery visitor');
    galleryDb.close();
    assert.equal((await post('/profile',{},token)).status,401);
    assert.equal((await (await post('/profile',{},await login())).json()).name,'Persistent name');
    db.close();console.log('Hosted build, two origins, browser binding, single-use proof, profile persistence and epoch rejection passed.');
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
test().catch(e=>{console.error(e);process.exitCode=1;});
