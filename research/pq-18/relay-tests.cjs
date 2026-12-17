'use strict';
// Local EDR driver only. Never use a configured wallet or a public endpoint.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {anchorFor,operationDigest,openLedger}=require('./relay-ledger.cjs');
// Retained by the controlling test process for the original nonce-three experiment.
function pin(header,tip=null) {
  return {
    check(h,t){assert.deepEqual(h,header);assert(tip && t===tip);},
    advance(previous,next){assert.equal(previous,tip);tip=next;},
    get tip(){return tip;}
  };
}
if(process.argv[2]==='--reopen') {
  const {parent,anchor,tip}=JSON.parse(fs.readFileSync(0,'utf8'));
  try {
    const book=openLedger(parent,anchor,false,pin(anchor,tip));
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
  let signals=0;
  const rpc=restricted((m,args,signal)=>{
    if(signal instanceof AbortSignal) signals++;
    return send(m,...args);
  });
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
  const witness=pin(anchor);
  let book;
  const reopen=(mode='clean')=>spawnSync(process.execPath,[__filename,'--reopen',mode],{
    input:JSON.stringify({parent,anchor,tip:witness.tip}),encoding:'utf8',timeout:10000});
  function restart(label) {
    const tip=book.snapshot().tip;
    book.close();
    const child=reopen();
    check(label,child.status===0 && child.stdout===tip);
    book=openLedger(parent,anchor,false,witness);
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
  function decision(label,o,n,reason,review) {
    const digest=operationDigest('first');
    const d=decide({observation:o,now,relayCoverageUnavailable:review.relayCoverageUnavailable,pendingRelay:review.pendingRelay,lowerRelayUnresolved:review.lowerRelayUnresolved,
      operation:{epoch:'0',nonce:'0',configuration:initial.state.configuration,method:'transfer',
        relayNonce:String(n),digest,signingSlots:[0,2],validAfter:String(BigInt(base.timestamp)),validUntil:String(BigInt(now)+600n)},
      intents:{coordinatorComplete:true,cancellation:false,epoch:'0',nonce:'0',signers:[0,2].map(slot=>({
        slot,floor:{epoch:'0',nonce:'0'},revision:'1',available:true,retained:true,revocation:false,transferDigest:digest}))}});
    if(review.relayCoverageUnavailable)assert(d.action==='blocked' && !d.releaseEligible);
    check(label,d.reason===reason && ['blocked','wait'].includes(d.action) && !d.executable);
    traces.push({label,syntheticIntents:true,inclusion:o.inclusion.status,action:d.action,reason:d.reason});
  }
  try {
    assert.throws(()=>openLedger(parent,anchor,true),/missing witness/);
    check('no witness refuses before creation',!fs.existsSync(dir));
    book=openLedger(parent,anchor,true,witness);
    check('other process refused while writer active',reopen().status===23);
    const cancelled=new AbortController();
    cancelled.abort();
    await assert.rejects(rpc('eth_chainId',[],cancelled.signal),{name:'AbortError'});
    check('already aborted request never dispatched to EDR',signals===0);
    const gap=await inspect('relative predecessor gaps',5,'predecessor_unknown');
    assert.deepEqual(gap.rows.map(r=>r.nonce),[3,4,5]);
    check('EDR read adapter receives abort signal',signals>0);
    decision('complete synthetic intents reach predecessor wait',initial,5,'relay_predecessor_unresolved',gap);
    decision('complete synthetic intents reach relay conflict',initial,3,'relay_conflict',await reconcile({rpc,snapshot:book.snapshot,observation:initial,scope,target:3}));
    const missing=await inspect('inspection cap refuses distant target',35,'window_unavailable');
    assert(missing.lowerRelayUnresolved && missing.relayCoverageUnavailable);
    decision('coverage failure blocks before predecessor wait',initial,35,'relay_coverage_unavailable',missing);
    const raw=await sign(3,'first'), raw4=await sign(4,'second'), raw5=await sign(5,'third');
    assert.throws(()=>book.record(raw5,'third',null,initial,scope));
    check('writer rejects missing lower record',book.snapshot().events.length===0);
    assert.throws(()=>book.record(raw,'other',null,initial,scope));
    check('operation binding checked before write',book.snapshot().events.length===0);
    const unsigned=nonce=>e.Transaction.from({type:2,chainId:31337,nonce,gasLimit:60000n,
      maxFeePerGas:3000000000n,maxPriorityFeePerGas:1000000000n,to:en.account,data:operationDigest('first')}).unsignedSerialized;
    assert.throws(()=>book.reserve(unsigned(0),'first'));
    book.reserve(unsigned(3),'first');
    check('reservation begins at proved nonzero floor',book.snapshot().events[0].kind==='reservation');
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
    for(const field of ['to','input','maxFeePerGas','v','nonce','from','type','chainId','value','gas','maxPriorityFeePerGas','accessList','r','s']) {
      await inspect('reported hash preserved but '+field+' changed',3,'evidence_unavailable',initial,
        {rpc:alter(pool=>{pool[0][field]=['to','from'].includes(field)?en.token:field==='nonce'?'0x4':field==='accessList'?[{}]:'0xff';return pool;})});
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
    assert.throws(()=>book.receipt(receipt));
    check('caller receipt refused',book.snapshot().attempts.length===3);
    const operation={hash:winner,digest:operationDigest('first'),relay,relayNonce:'3',
      data:operationDigest('first'),method:'transfer',request:{nonce:'0'}};
    const withTx={trusted,operation,previousInclusion:null};
    const mined=await observe(withTx);
    const verified=await inspect('verified mined replacement advances window',4,'target_unrecorded',mined,{scope:withTx});
    decision('outer revert reaches relay conflict',mined,4,'relay_conflict',verified);
    assert.throws(()=>book.receipt({...verified}));
    book.receipt(verified);
    assert.throws(()=>book.receipt(verified));
    check('receipt requires original single use review',book.snapshot().events.at(-1).kind==='receipt');
    for(const which of ['transactions','receipt','receiptsRoot','transactionsRoot']) {
      const altered=async(m,args,signal)=>{
        const data=structuredClone(await rpc(m,args,signal));
        if(which==='receipt' && m==='eth_getTransactionReceipt') data.status='0x1';
        if(m==='eth_getBlockByNumber' && args[1] && which!=='receipt')
          data[which]=which==='transactions'?[]:e.ZeroHash;
        return data;
      };
      await inspect('changed canonical '+which,4,'evidence_unavailable',mined,{rpc:altered,scope:withTx});
    }
    assert(await send('evm_revert',checkpoint));
    await send('evm_setNextBlockTimestamp',Number(BigInt(receipt.blockNumber))+Number(BigInt(base.timestamp))+10);
    const prior={...withTx,previousInclusion:mined.inclusion.receipt};
    // Mine a different block without the restored pending candidate.
    if((await rpc('eth_pendingTransactions',[])).length) await send('hardhat_dropTransaction',winner);
    await send('evm_mine');
    const orphan=await observe(prior);
    check('real receipt orphaned by branch change',orphan.inclusion.status==='orphaned_local');
    const stale=await inspect('orphaned lower attempt becomes pending again',4,'orphaned_pending',orphan,{scope:prior});
    decision('orphan with full synthetic intents waits on predecessor',orphan,4,'relay_predecessor_unresolved',stale);
    // Driver-only replay of the same disposable revert to simulate reinclusion.
    await send('eth_sendRawTransaction',third);
    await send('evm_mine');
    const again=await observe(prior);

    check('same hash re-included at different block',again.inclusion.status==='included_reverted_local' &&
      again.inclusion.receipt.hash!==mined.inclusion.receipt.hash);
    book.receipt(await inspect('new canonical receipt accounted for',4,'target_unrecorded',again,{scope:prior}));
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
      rpc:restricted((m,p,signal)=>new Promise(resolve=>signal.addEventListener('abort',()=>{aborted=true;resolve(null);} )))});
    assert(aborted);
    await inspect('total budget bounds successive reads',7,'overall_timeout',advanced,{budgetMs:100,callMs:500,
      rpc:async(m,p)=>{await new Promise(r=>setTimeout(r,40));return rpc(m,p);}});
    const error=await inspect('fabricated snapshot callback refused',7,'evidence_unavailable',advanced,{snapshot:()=>book.snapshot()});
    decision('read failure blocks before relay conflict',advanced,7,'relay_coverage_unavailable',error);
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
    // Separate whole-history experiment. Keep the legacy key for negative controls only.
    const {freshRelay}=require('./relay-lab.cjs');
    const labRelay=freshRelay();
    const full={...scope,trusted:{...trusted,relay:labRelay.relay}};
    await send('hardhat_setBalance',labRelay.relay,e.toQuantity(10n**18n));
    await send('evm_mine');
    const zero=await observe(full);
    labRelay.start(parent,zero,full);
    const home=path.join(parent,labRelay.relay);
    const inspectFull=async(o,target,expected,label)=>{
      const r=await labRelay.inspect(rpc,o,full,target);
      if(r.reason!==expected) console.log(label,r.reason);
      check(label,r.reason===expected && r.pendingRelay==='unknown' && !r.executable && r.action==='blocked');
      traces.push({label,target,reason:r.reason,rows:r.rows});
      return r;
    };
    await inspectFull(zero,0,'target_unrecorded','fresh proof at nonce zero');
    labRelay.close();
    const backup=path.join(parent,'old');
    fs.cpSync(home,backup,{recursive:true});
    labRelay.reopen();
    let current=zero;
    for(let i=0;i<4;i++) {
      const {raw,hash}=await labRelay.prepare('lab-'+i,current,full);
      const event=n=>JSON.parse(fs.readFileSync(path.join(home,String(n).padStart(3,'0')))).data;
      const reservation=event(2*i+1),candidate=event(2*i+2);
      check('committed reservation and signed attempt '+i,reservation.kind==='reservation' &&
        e.Transaction.from(raw).unsignedSerialized===reservation.unsigned && candidate.raw===raw && candidate.hash===hash);
      assert.equal(await send('eth_sendRawTransaction',raw),hash);
      await send('evm_mine');
      current=await observe(full);
    }
    labRelay.close();
    labRelay.reopen();
    const fullReview=await inspectFull(current,4,'target_unrecorded','all four relay consumptions verified across reopen');
    decision('whole history still blocks',current,4,'relay_conflict',fullReview);
    for(const slot of ['controlNonce','spendNonce']) {
      const snap=await send('evm_snapshot');
      await send('hardhat_setStorageAt',en.account,e.toQuantity(BigInt(en.slots[slot])),e.toBeHex(1,32));
      await send('evm_mine');
      await inspectFull(await observe(full),4,'account_nonce_changed',slot+' drift blocks');
      assert(await send('evm_revert',snap));
    }
    labRelay.close();
    const restore=path.join(parent,'latest');
    fs.cpSync(home,restore,{recursive:true});
    for(const change of ['coordinated truncation','whole tree restore','changed starting header']) {
      if(change==='coordinated truncation') {
        for(const file of ['007','008']) fs.unlinkSync(path.join(home,file));
        fs.truncateSync(path.join(home,'commits'),7*32);
      } else if(change==='whole tree restore') {
        fs.rmSync(home,{recursive:true});
        fs.cpSync(backup,home,{recursive:true});
      } else {
        const file=path.join(home,'000'), row=JSON.parse(fs.readFileSync(file));
        row.data.floor='1';
        fs.writeFileSync(file,JSON.stringify(row)+'\n');
      }
      assert.throws(()=>labRelay.reopen(),change==='changed starting header'?undefined:/witness mismatch/);
      assert.throws(()=>labRelay.reopen(),{code:'EEXIST'});
      check(change+' refuses and leaves writer lock',fs.existsSync(path.join(home,'writer')));
      // Isolated test teardown only. No reclamation API.
      fs.rmSync(home,{recursive:true});
      fs.cpSync(restore,home,{recursive:true});
    }
    labRelay.reopen();
    fs.writeFileSync(path.join(home,'009'),'torn');
    await assert.rejects(labRelay.prepare('fifth',current,full));
    check('damaged history withholds signed attempt',!fs.existsSync(path.join(home,'010')));
    labRelay.close();
    fs.unlinkSync(path.join(home,'009'));
    labRelay.reopen();
    const originalOpen=fs.openSync;
    let fault=false;
    try {
      fs.openSync=function(file,...args) {
        if(file===path.join(home,'009')) { fault=true; throw Error('reservation write failed'); }
        return originalOpen(file,...args);
      };
      await assert.rejects(labRelay.prepare('fifth',current,full),/reservation write failed/);
    } finally { fs.openSync=originalOpen; }
    assert.throws(()=>labRelay.close());
    assert.throws(()=>labRelay.reopen(),{code:'EEXIST'});
    check('failed append leaves lock without signed bytes',fault && !fs.existsSync(path.join(home,'010')));
    const stopped=freshRelay();
    const stopScope={...scope,trusted:{...trusted,relay:stopped.relay}};
    await send('hardhat_setBalance',stopped.relay,e.toQuantity(10n**18n));
    await send('evm_mine');
    const stopObs=await observe(stopScope);
    stopped.start(parent,stopObs,stopScope);
    const stopDir=path.join(parent,stopped.relay);
    try {
      fs.openSync=function(file,...args) {
        if(file===path.join(stopDir,'002')) throw Error('signed record write failed');
        return originalOpen(file,...args);
      };
      await assert.rejects(stopped.prepare('cut',stopObs,stopScope),/signed record write failed/);
    } finally { fs.openSync=originalOpen; }
    assert.throws(()=>stopped.close());
    check('interruption after reservation releases no signed result',
      JSON.parse(fs.readFileSync(path.join(stopDir,'001'))).data.kind==='reservation' &&
      !fs.existsSync(path.join(stopDir,'002')) && fs.existsSync(path.join(stopDir,'writer')));
    const report={passed:checks.length,checks,traces,scope:'Private EDR relay, synthetic complete intents, no wallet authorization or execution capability.'};
    fs.writeFileSync(path.join(__dirname,'results/relay-tests.json'),JSON.stringify(report,null,2)+'\n');
  } finally {
    try { if(book) book.close(); } finally { fs.rmSync(parent,{recursive:true,force:true}); }
  }
}
