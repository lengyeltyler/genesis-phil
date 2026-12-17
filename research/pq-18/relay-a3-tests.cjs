'use strict';
// Disposable Hardhat driver only. Never load a wallet or accept an RPC endpoint.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {collect,provedEnrollment}=require('./observe.cjs');
const {anchorFor,openLedger}=require('./relay-ledger.cjs');
const {restricted}=require('./local-node-preflight.cjs');
const {reconcile}=require('./relay-reconcile.cjs');
const {accountAt,header,body}=require('./relay-roots.cjs');
const {labels}=require('./relay-enrollment.cjs');
const lab=path.resolve(__dirname,'../pq-01');
const req=require('node:module').createRequire(path.join(lab,'package.json'));
const e=req('ethers'),solc=req('solc');
const checks=[];
function check(name,value){assert(value,name);checks.push(name);console.log('PASS',name);}
function compile(){
  const sources={};
  for(const [dir,names] of [[5,['SLH128sV5Study']],[6,['ControlV6Study','TransferStudy','Adversaries']],[9,['TransferRevokeStudy']]])
    for(const n of names) sources[n+'.sol']={content:fs.readFileSync(path.join(__dirname,'../pq-0'+dir,n+'.sol'),'utf8')};
  const c=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{viaIR:true,
    optimizer:{enabled:true,runs:200},evmVersion:'cancun',outputSelection:{'*':{'*':['abi','evm.bytecode.object','storageLayout']}}}})));
  assert(!c.errors?.some(x=>x.severity==='error'));
  return n=>Object.values(c.contracts).map(x=>x[n]).find(Boolean);
}
async function main(){
  process.chdir(lab);
  process.env.HARDHAT_CONFIG=path.join(lab,'hardhat.config.cjs');
  process.env.HARDHAT_NETWORK='hardhat';
  const hre=req('hardhat');
  assert(hre.network.name==='hardhat' && !hre.network.config.forking?.enabled);
  const send=(method,params)=>hre.network.provider.send(method,params);
  const rpc=restricted(send),read=(m,...args)=>rpc(m,args);
  const latest=()=>read('eth_getBlockByNumber','latest',false);
  const genesis=await latest();
  check('fresh private chain',genesis.number==='0x0' && BigInt(await read('eth_chainId'))===31337n);
  const artifact=compile(),provider=new e.BrowserProvider(hre.network.provider);
  const signer=await provider.getSigner(),relay=(await provider.getSigner(1)).address.toLowerCase();
  async function deploy(name,...args){
    const a=artifact(name);
    const c=await new e.ContractFactory(a.abi,a.evm.bytecode.object,signer).deploy(...args);
    await c.waitForDeployment();
    return c;
  }
  const sph=(await import(req.resolve('@noble/post-quantum/slh-dsa.js'))).slh_dsa_sha2_128s;
  const pairs=Array.from({length:3},()=>sph.keygen());
  const keys=pairs.map(p=>e.hexlify(p.publicKey));
  const verifier=await deploy('SLH128sV5Study'),token=await deploy('LabToken');
  const codehash=async c=>e.keccak256(await provider.getCode(c.target));
  const vh=await codehash(verifier),th=await codehash(token);
  const account=await deploy('TransferRevokeStudy',verifier.target,vh,keys,token.target,th);
  const layout=artifact('TransferRevokeStudy').storageLayout.storage;
  const slot=k=>{const x=layout.find(s=>s.label===k);assert(x && x.offset===0);return x.slot;};
  const slots=Object.fromEntries(labels.map((k,i)=>[k,i<3?String(BigInt(slot('keys'))+BigInt(i)):slot(k)]));
  const en={account:account.target.toLowerCase(),accountCodehash:await codehash(account),verifier:verifier.target.toLowerCase(),
    verifierCodehash:vh,token:token.target.toLowerCase(),tokenCodehash:th,profile:await account.profile(),slots};
  const scope={trusted:{chainId:'31337',genesisHash:genesis.hash,relay,enrollment:en,abi:[]},operation:null,previousInclusion:null};
  const start=await latest();
  const signerCheckpoints=[0,2].map(slot=>({slot,number:String(BigInt(start.number)),hash:start.hash}));
  async function inspect(){
    const b=await latest();
    header(b);
    const p=await accountAt(b,en,read);
    const o=await collect({...scope,rpc,signerCheckpoints,now:String(BigInt(b.timestamp))});
    assert.equal(o.status,'ok');
    assert.equal(o.head.hash,b.hash);
    assert.equal(provedEnrollment(o),p.digest);
    return {b,p,o};
  }
  const base=await inspect(),anchor=anchorFor(base.o,scope);
  check('constructor enrolled three SLH keys',keys.every((k,i)=>BigInt(k)===BigInt(base.p.state['key'+i])));
  check('account nonce and all ten slots proved',base.p.nonce==='1' && labels.slice(3).every(k=>base.p.state[k]==='0'));
  check('anchor binds proved slot digest',anchor.enrollment===base.p.digest && anchor.floor==='0');
  for(const k of labels) {
    await assert.rejects(accountAt(start,en,async(...args)=>{
      const p=structuredClone(await read(...args));
      const field=p.storageProof.find(x=>BigInt(x.key)===BigInt(slots[k]));
      field.value=e.toQuantity(BigInt(field.value)+1n);
      return p;
    }));
    check('modified proof value refused for '+k,true);
  }
  const parent=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'phil-relay-'));
  const store=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'phil-witness-'));
  let book,tip=null;
  try {
    async function creation(contract,codeHash){
      const tx=contract.deploymentTransaction().hash;
      const receipt=await read('eth_getTransactionReceipt',tx);
      assert(receipt.transactionHash===tx && receipt.contractAddress===contract.target.toLowerCase());
      const b=await read('eth_getBlockByNumber',receipt.blockNumber,false);
      header(b);
      assert(b.hash===receipt.blockHash && b.transactions[Number(BigInt(receipt.transactionIndex))]===tx);
      return {address:receipt.contractAddress,codeHash,tx,receipt};
    }
    const evidence={slots,
      account:await creation(account,en.accountCodehash),verifier:await creation(verifier,vh),token:await creation(token,th)};
    const family=await require('./relay-custodian-tests.cjs').main({anchor,evidence});
    check('real enrollment survives family loss with custodian and rejects rollback',family.length===2);
    const session=require('./relay-bootstrap.cjs').enroll(store,anchor,evidence);
    check('authority pins three deployments before first write',session.read().state.count===0 && !fs.readdirSync(parent).length);
    book=openLedger(parent,anchor,true,{
      check(h,t){assert.deepEqual(h,anchor);assert(tip && t===tip && t===session.read().state.tip);},
      advance(old,next){assert.equal(old,tip);assert.equal(next,session.read().state.tip);tip=next;}
    });
    const diagnose=async(o,expected,label=expected)=>{
      const r=await reconcile({rpc,observation:o,scope,snapshot:book.snapshot,target:0});
      check(label,r.reason===expected && r.pendingRelay==='unknown' && r.action==='blocked' && r.executable===false);
    };
    await diagnose(base.o,'target_unrecorded');
    for(const control of [true,false]){
      const snap=await send('evm_snapshot',[]);
      const args=[0,0,BigInt(start.timestamp),BigInt(start.timestamp)+3600n];
      if(control) args.push(e.ZeroHash);
      const digest=await account[control?'invalidateDigest':'revokeDigest'](args);
      const context=e.toUtf8Bytes(control?'Phil.PQ.Control.v2':'Phil.PQ.SpendRevoke.v1');
      const signatures=[0,2].map(i=>sph.sign(e.getBytes(digest),pairs[i].secretKey,{context}));
      const method=control?'invalidateNonce':'revokeSpend';
      const tx=await account[method](args,[0,2],signatures,{gasLimit:15000000n,type:2});
      assert.equal((await tx.wait()).status,1);
      const head=await inspect();
      const receipts=await body(await read('eth_getBlockByNumber',head.b.number,true),read);
      const key=control?'controlNonce':'spendNonce';
      check(method+' root-checked and isolated',receipts.has(tx.hash) && head.p.digest!==base.p.digest &&
        labels.every(k=>head.p.state[k]===(k===key?'1':base.p.state[k])));
      await diagnose(head.o,'account_nonce_changed',method+' nonce change blocks');
      assert(await send('evm_revert',[snap]));
      check(method+' rollback restores baseline proof',(await inspect()).p.digest===base.p.digest);
    }
    book.close();
    book=null;
    await require('./relay-restart.cjs').experiment(parent,anchor,tip,check,session,store);
  } finally {
    for(const p of pairs)p.secretKey.fill(0);
    try {book?.close();} finally {fs.rmSync(store,{recursive:true,force:true});fs.rmSync(parent,{recursive:true,force:true});}
  }
  fs.writeFileSync(path.join(__dirname,'results/relay-a3-tests.json'),JSON.stringify({passed:checks.length,checks},null,2)+'\n');
}
main().catch(err=>{console.error(err.code||err.name,err.stack?.split('\n').filter(l=>l.includes(' at ')&&l.includes('relay-a3-tests.cjs')).slice(-3));process.exitCode=1;});
