'use strict';
// Local EDR driver only. Never use a configured wallet or a public endpoint.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {anchorFor,operationDigest,openLedger}=require('./relay-ledger.cjs');
if(process.argv[2]==='--reopen') {
  const {parent,anchor}=JSON.parse(fs.readFileSync(0,'utf8'));
  try {
    const book=openLedger(parent,anchor);
    process.stdout.write(book.snapshot().tip);
    if(process.argv[3]!=='abandon') book.close();
  } catch(error) { process.exitCode=error.code==='EEXIST'?23:1; }
} else {
  run().catch(error=>{console.error('Relay experiment failed:',error.code||error.name,error.stack?.split('\n').filter(l=>l.includes('relay-tests.cjs')).slice(-3)); process.exitCode=1;});
}
async function run() {
  const {collect}=require('./observe.cjs'),{decide}=require('./decision.cjs');
  const {restricted}=require('./local-node-preflight.cjs'),{reconcile}=require('./relay-reconcile.cjs');
  const lab=path.resolve(__dirname,'../pq-01');
  process.chdir(lab);
  process.env.HARDHAT_NETWORK='hardhat';
  process.env.HARDHAT_CONFIG=path.join(lab,'hardhat.config.cjs');
  const req=require('node:module').createRequire(path.join(lab,'package.json'));
  const e=req('ethers'),hre=req('hardhat');
  assert(hre.network.name==='hardhat' && !hre.network.config.forking?.enabled);
  const send=(method,...args)=>hre.network.provider.send(method,args);
  const rpc=restricted((m,args)=>send(m,...args));
  const checks=[],traces=[];
  function check(name,ok) {assert(ok,name);checks.push(name);console.log('PASS',name);}
  const wallet=e.Wallet.createRandom(),relay=wallet.address.toLowerCase();
  const slots=['key0','key1','key2','epoch','controlNonce','pendingId','pendingConfig','readyAt','entered','spendNonce'];
  const en={slots:Object.fromEntries(slots.map((key,i)=>[key,String(i)]))};
  const block=tag=>rpc('eth_getBlockByNumber',[tag,false]);
  const genesis=await block('0x0');
  assert.equal((await block('latest')).hash,genesis.hash);
  assert.equal(BigInt(await rpc('eth_chainId',[])),31337n);
  for(const [key,n,code] of [['account',100,'0x60006000fd'],['verifier',101,'0x00'],['token',102,'0x600000']]) {
    en[key]=e.toBeHex(n,20);
    en[key+'Codehash']=e.keccak256(code);
    await send('hardhat_setCode',en[key],code);
  }
  for(let i=0;i<3;i++) await send('hardhat_setStorageAt',en.account,e.toQuantity(i),e.toBeHex(i+1,32));
  en.profile=e.keccak256(e.AbiCoder.defaultAbiCoder().encode(['bytes32','bytes32','address','bytes32'],
    [e.id('Phil.PQ.VerifierProfile.v1'),e.id('FIPS205.SLH-DSA-SHA2-128s.pure'),en.verifier,en.verifierCodehash]));
  await send('hardhat_setBalance',relay,e.toQuantity(10n**18n));
  await send('hardhat_setNonce',relay,'0x3');
  await send('evm_mine');
  await send('evm_setAutomine',false);
  const base=await block('latest'),now=String(BigInt(base.timestamp)+60n);
  const trusted={chainId:'31337',genesisHash:genesis.hash,relay,enrollment:en,abi:[]};
  const scope={trusted,operation:null,previousInclusion:null};
  const signerCheckpoints=[0,2].map(slot=>({slot,number:'1',hash:base.hash}));
  async function observe(s=scope) {
    const o=await collect({rpc,...s,now,signerCheckpoints});
    assert.equal(o.status,'ok'); return o;
  }
  const initial=await observe(),anchor=anchorFor(initial,scope);
  check('proof anchored start at relay nonce three',anchor.floor==='3');
  const parent=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'phil-relay-'));
  const dir=path.join(parent,relay);
  let book;
  const reopen=(mode='clean')=>spawnSync(process.execPath,[__filename,'--reopen',mode],{
    input:JSON.stringify({parent,anchor}),encoding:'utf8',timeout:10000});
  function restart(label) {
    const tip=book.snapshot().tip;
    book.close();
    const child=reopen();
    check(label,child.status===0 && child.stdout===tip);
    book=openLedger(parent,anchor);
  }
  const sign=(nonce,operation,price=3)=>wallet.signTransaction({type:2,chainId:31337,nonce,
    gasLimit:60000n,maxFeePerGas:BigInt(price)*1000000000n,maxPriorityFeePerGas:BigInt(price-2)*1000000000n,
    value:0,to:en.account,data:operationDigest(operation)});
  async function inspect(label,target,reason,o=initial,extra={}) {
    const r=await reconcile({rpc,snapshot:book.snapshot,observation:o,scope,target,...extra});
    if(r.reason!==reason) console.log('unexpected reason',label,r.reason,reason);
    check(label,r.reason===reason && r.pendingRelay==='unknown' && !r.executable && r.action==='blocked');
    traces.push({label,target,reason:r.reason,rows:r.rows});
    return r;
  }
  function decision(label,o,n,reason) {
    const digest=operationDigest('first');
    const d=decide({observation:o,now,pendingRelay:o.pendingRelay,lowerRelayUnresolved:BigInt(o.state.relayNonce)<BigInt(n),
      operation:{epoch:'0',nonce:'0',configuration:initial.state.configuration,method:'transfer',
        relayNonce:String(n),digest,signingSlots:[0,2],validAfter:String(BigInt(base.timestamp)),validUntil:String(BigInt(now)+600n)},
      intents:{coordinatorComplete:true,cancellation:false,epoch:'0',nonce:'0',signers:[0,2].map(slot=>({
        slot,floor:{epoch:'0',nonce:'0'},revision:'1',available:true,retained:true,revocation:false,transferDigest:digest}))}});
    check(label,d.reason===reason && ['blocked','wait'].includes(d.action) && !d.executable);
    traces.push({label,syntheticIntents:true,inclusion:o.inclusion.status,action:d.action,reason:d.reason});
  }
  try {
    book=openLedger(parent,anchor,true);
    check('other process refused while writer active',reopen().status===23);
    const gap=await inspect('relative predecessor gaps',5,'predecessor_unknown');
    assert.deepEqual(gap.rows.map(r=>r.nonce),[3,4,5]);
    decision('complete synthetic intents reach predecessor wait',initial,5,'relay_predecessor_unresolved');
    decision('complete synthetic intents reach relay conflict',initial,3,'relay_conflict');
    await inspect('inspection cap refuses distant target',35,'window_unavailable');
    const raw=await sign(3,'first'), raw4=await sign(4,'second'), raw5=await sign(5,'third');
    assert.throws(()=>book.record(raw5,'third',null,initial,scope));
    check('writer rejects missing lower record',book.snapshot().events.length===0);
    assert.throws(()=>book.record(raw,'other',null,initial,scope));
    check('operation binding checked before write',book.snapshot().events.length===0);
    const h3=book.record(raw,'first',null,initial,scope);
    restart('fresh process reads flushed bytes before submission');
    await inspect('attempt with no broadcast evidence',3,'outcome_unknown');
    assert.equal(await send('eth_sendRawTransaction',raw),h3);
    restart('fresh process after submission with lost reply');
    await inspect('original observed in pool',3,'local_pending');
    const alter=fn=>async(m,args)=>{
      const response=await rpc(m,args);
      return m==='eth_pendingTransactions'?fn(structuredClone(response)):response;
    };
    for(const field of ['to','input','maxFeePerGas','v','nonce','from']) {
      await inspect('reported hash preserved but '+field+' changed',3,'evidence_unavailable',initial,
        {rpc:alter(pool=>{pool[0][field]=['to','from'].includes(field)?en.token:field==='nonce'?'0x4':'0xff';return pool;})});
    }
    const second=await sign(3,'first',5),third=await sign(3,'first',7);
    const h2=book.record(second,'first',h3,initial,scope);
    await inspect('recorded replacement not yet seen',3,'superseded_candidate');
    assert.equal(await send('eth_sendRawTransaction',second),h2);
    assert.throws(()=>book.record(third,'first',h3,initial,scope));
    const winner=book.record(third,'first',h2,initial,scope);
    assert.equal(await send('eth_sendRawTransaction',third),winner);
    check('linked two replacements without erasing original',book.snapshot().attempts.length===3);
    const checkpoint=await send('evm_snapshot');
    await send('evm_mine');
    const receipt=await rpc('eth_getTransactionReceipt',[winner]);
    assert.equal(receipt.status,'0x0');
    book.receipt(receipt);
    const operation={hash:winner,digest:operationDigest('first'),relay,relayNonce:'3',
      data:operationDigest('first'),method:'transfer',request:{nonce:'0'}};
    const withTx={trusted,operation,previousInclusion:null};
    const mined=await observe(withTx);
    decision('outer revert reaches relay conflict',mined,3,'relay_conflict');
    await inspect('verified mined replacement advances window',4,'target_unrecorded',mined,{scope:withTx});
    assert(await send('evm_revert',checkpoint));
    await send('evm_setNextBlockTimestamp',Number(BigInt(receipt.blockNumber))+Number(BigInt(base.timestamp))+10);
    const prior={...withTx,previousInclusion:mined.inclusion.receipt};
    // Mine a different block without the restored pending candidate.
    if((await rpc('eth_pendingTransactions',[])).length) await send('hardhat_dropTransaction',winner);
    await send('evm_mine');
    const orphan=await observe(prior);
    check('real receipt orphaned by branch change',orphan.inclusion.status==='orphaned_local');
    await inspect('orphaned lower attempt becomes pending again',4,'orphaned_pending',orphan,{scope:prior});
    decision('orphan with full synthetic intents stays blocked',orphan,3,'relay_conflict');
    // Driver-only replay of the same disposable revert to simulate reinclusion.
    await send('eth_sendRawTransaction',third);
    await send('evm_mine');
    const again=await observe(prior);
    book.receipt(await rpc('eth_getTransactionReceipt',[winner]));
    check('same hash re-included at different block',again.inclusion.status==='included_reverted_local' &&
      again.inclusion.receipt.hash!==mined.inclusion.receipt.hash);
    await inspect('new canonical receipt accounted for',4,'target_unrecorded',again,{scope:prior});
    const next=await observe();
    book.record(raw4,'second',null,next,scope);
    book.record(raw5,'third',null,next,scope);
    await send('eth_sendRawTransaction',raw5);
    await inspect('higher queued while predecessor uncertain',5,'outcome_unknown',next);
    await inspect('another operation beyond target blocks account',4,'other_attempt_busy',next);
    await send('eth_sendRawTransaction',raw4);
    await inspect('two operations pending',5,'predecessor_busy',next);
    const foreign=await sign(6,'outside');
    await send('eth_sendRawTransaction',foreign);
    await inspect('unrecorded candidate beyond target',5,'foreign_candidate',next);
    await send('evm_mine');
    const advanced=await observe();
    await inspect('unrecorded mined transaction stops account',7,'foreign_consumption',advanced);
    let aborted=false;
    await inspect('hanging read receives abort signal',7,'call_timeout',advanced,{callMs:30,
      rpc:(m,p,signal)=>new Promise(resolve=>signal.addEventListener('abort',()=>{aborted=true;resolve(null);} ))});
    assert(aborted);
    await inspect('total budget bounds successive reads',7,'overall_timeout',advanced,{budgetMs:100,callMs:500,
      rpc:async(m,p)=>{await new Promise(r=>setTimeout(r,40));return rpc(m,p);}});
    await inspect('fabricated snapshot callback refused',7,'evidence_unavailable',advanced,{snapshot:()=>book.snapshot()});
    const lastFile=path.join(dir,String(book.snapshot().events.length).padStart(3,'0'));
    const tail=fs.readFileSync(lastFile);
    fs.unlinkSync(lastFile);
    await inspect('missing tail detected against commit record',7,'evidence_unavailable',advanced);
    fs.writeFileSync(lastFile,tail,{mode:0o600});
    const commits=path.join(dir,'commits'),savedCommits=fs.readFileSync(commits);
    fs.truncateSync(commits,savedCommits.length-1);
    await inspect('partial commit refuses',7,'evidence_unavailable',advanced);
    fs.writeFileSync(commits,savedCommits);
    const file=path.join(dir,'001'),saved=fs.readFileSync(file);
    fs.unlinkSync(file);
    await inspect('missing record refuses',7,'evidence_unavailable',advanced);
    fs.writeFileSync(file,saved,{mode:0o600});
    fs.writeFileSync(path.join(dir,'extra'),'unknown');
    await inspect('extra ledger artifact refuses',7,'evidence_unavailable',advanced);
    fs.unlinkSync(path.join(dir,'extra'));
    fs.writeFileSync(file,saved.subarray(0,-1));
    await inspect('torn record refuses',7,'evidence_unavailable',advanced);
    fs.writeFileSync(file,saved);
    book.close();
    book=null;
    check('writer exit leaves lock and refuses automatic takeover',reopen('abandon').status===0 && reopen().status===23);
    const report={passed:checks.length,checks,traces,scope:'Private EDR relay, synthetic complete intents, no wallet authorization or execution capability.'};
    fs.writeFileSync(path.join(__dirname,'results/relay-tests.json'),JSON.stringify(report,null,2)+'\n');
  } finally {
    try { if(book) book.close(); } finally { fs.rmSync(parent,{recursive:true,force:true}); }
  }
}
