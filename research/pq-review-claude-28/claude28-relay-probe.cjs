'use strict';
// Claude review 28: relay ledger and reconciler probe. Scripted RPC over the repository's
// synthetic MPT fixture (relay nonce 4 at head 10). Not EDR. Random throwaway key, never funded,
// never broadcast. Ledger trees live under an isolated TMPDIR parent and are removed at the end.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const OUT=process.argv[2];
if(process.argv[2]==='--child'){ // child: open (and optionally leave) a writer
  const {openLedger}=require('./relay-ledger.cjs');
  const {parent,anchor,mode}=JSON.parse(fs.readFileSync(0,'utf8'));
  try{const b=openLedger(parent,anchor);process.stdout.write(b.snapshot().tip);if(mode!=='abandon')b.close();}
  catch(e){process.stdout.write('ERR:'+(e.code||e.message.slice(0,60)));process.exitCode=e.code==='EEXIST'?23:1;}
  return;
}
(async()=>{
const e=require('../pq-01/node_modules/ethers');
const {collect}=require('./observe.cjs'),{fixture}=require('./fixtures.cjs');
const {anchorFor,operationDigest,openLedger}=require('./relay-ledger.cjs');
const {reconcile}=require('./relay-reconcile.cjs');
const out={scope:'Scripted RPC over synthetic MPT fixture; ledger on private temp parent. Not EDR.',ledger:{},reconcile:{},fuzz:null};
const r=fn=>{try{const v=fn();return v&&v.then?v.then(x=>'ok:'+(typeof x==='string'?x.slice(0,10):'obj'),err=>'threw:'+(err.code||'assert')):'ok'}catch(err){return 'threw:'+(err.code||'assert');}};
const tmp=fs.realpathSync(os.tmpdir());
const wallet=e.Wallet.createRandom(),relay=wallet.address.toLowerCase();
const f=await fixture({relayAddress:relay});
const scope={trusted:f.trusted,operation:null,previousInclusion:null};
const o=await collect({...f,operation:null});assert.equal(o.status,'ok');
const anchor=anchorFor(o,scope);out.anchorFloor=anchor.floor;out.anchorHeight=anchor.height;
const account=f.trusted.enrollment.account;
const sign=(nonce,op,price=3,extra={})=>wallet.signTransaction({type:2,chainId:31337,nonce,gasLimit:60000n,
  maxFeePerGas:BigInt(price)*10n**9n,maxPriorityFeePerGas:BigInt(price-2)*10n**9n,value:0,to:account,data:operationDigest(op),...extra});
const parents=[];
const mk=()=>{const p=fs.mkdtempSync(path.join(tmp,'phil-relay-'));parents.push(p);return p;};
const child=(parent,mode='clean',a=anchor)=>spawnSync(process.execPath,[__filename,'--child'],{input:JSON.stringify({parent,anchor:a,mode}),encoding:'utf8',timeout:10000});
const L=out.ledger;
try{
  // Writer exclusivity, clean reopen vs interruption.
  let p=mk(),book=openLedger(p,anchor,true);
  L.secondWriterSameProcess=r(()=>openLedger(p,anchor));
  L.otherProcessWhileActive=child(p).status;
  const raw4=await sign(4,'first'),raw5=await sign(5,'second');
  L.recordFirst=r(()=>book.record(raw4,'first',null,o,scope));
  const tip1=book.snapshot().tip;book.close();
  const c=child(p);L.cleanReopen={status:c.status,sameTip:c.stdout===tip1};
  const ab=child(p,'abandon');L.abandonedWriterExit=ab.status;L.reopenAfterAbandon=child(p).status;
  const dir=path.join(p,relay);L.lockLeftAfterAbandon=fs.existsSync(path.join(dir,'writer'));
  // Interrupted append (record written, commit absent) after operator removes the stale lock.
  fs.unlinkSync(path.join(dir,'writer'));
  book=openLedger(p,anchor);book.record(raw5,'second',null,o,scope);const tip2=book.snapshot().tip;book.close();
  const rec2=path.join(dir,'002'),save2=fs.readFileSync(rec2),commits=path.join(dir,'commits'),saveC=fs.readFileSync(commits);
  fs.truncateSync(commits,saveC.length-32);
  const ia=child(p);L.interruptedAppendReopen={status:ia.status,out:ia.stdout};
  L.failedOpenLeavesNewLock=fs.existsSync(path.join(dir,'writer'));
  if(L.failedOpenLeavesNewLock)fs.unlinkSync(path.join(dir,'writer'));
  // Coordinated rollback: drop the record too -> consistent shorter ledger opens silently.
  fs.unlinkSync(rec2);
  const rb=child(p);L.coordinatedRollback={status:rb.status,tipIsEarlier:rb.stdout===tip1,detected:rb.status!==0};
  // Whole-store rollback: restore the later state, then an older copy of the whole directory.
  fs.writeFileSync(rec2,save2,{mode:0o600});fs.writeFileSync(commits,saveC);
  const snapNew=child(p);L.restoredLater={status:snapNew.status,tip:snapNew.stdout===tip2};
  // Reopen with a different supplied anchor (header mismatch) and with a fabricated store + matching anchor.
  L.reopenWrongAnchor=child(p,'clean',{...anchor,block:'0x'+'ab'.repeat(32)}).status;
  const p2=mk(),d2=path.join(p2,relay);fs.mkdirSync(d2,{mode:0o700});
  const fake={...anchor,floor:'0',block:'0x'+'cd'.repeat(32)};
  const hdr=Buffer.from(JSON.stringify({seq:0,previous:null,data:fake})+'\n');
  fs.writeFileSync(path.join(d2,'000'),hdr,{mode:0o600});
  fs.writeFileSync(path.join(d2,'commits'),Buffer.from(require('node:crypto').createHash('sha256').update(hdr).digest()),{mode:0o600});
  const fb=child(p2,'clean',fake);L.handWrittenStoreWithSuppliedHeader={status:fb.status,opened:fb.status===0};
  // Record rules.
  book=openLedger(p,anchor);
  const raw6=await sign(6,'third'),r4b=await sign(4,'first',3),r4c=await sign(4,'first',5),r4tip=await sign(4,'first',4,{maxPriorityFeePerGas:10n**9n});
  L.replacementSameFees=r(()=>book.record(await0(r4b),'first',null,o,scope));
  function await0(x){return x;}
  L.replacementWrongParent=r(()=>book.record(r4c,'first','0x'+'11'.repeat(32),o,scope));
  L.replacementTipNotRaised=r(()=>book.record(r4tip,'first',book.snapshot().attempts[0].hash,o,scope));
  L.differentOperationSameNonce=r(async()=>book.record(await sign(4,'other',9),'other',book.snapshot().attempts[0].hash,o,scope));
  L.gap=r(async()=>book.record(await sign(8,'gap'),'gap',null,o,scope));
  L.otherToAddress=r(async()=>book.record(await sign(6,'third',3,{to:f.trusted.enrollment.token}),'third',null,o,scope));
  L.gasLimitChanged=r(async()=>book.record(await sign(6,'third',3,{gasLimit:60001n}),'third',null,o,scope));
  L.uppercaseRawHex=r(()=>book.record(raw6.toUpperCase().replace('0X','0x'),'third',null,o,scope));
  L.receiptUnknownHash=r(()=>book.receipt({transactionHash:'0x'+'22'.repeat(32),blockNumber:'0xb',blockHash:'0x'+'33'.repeat(32),status:'0x1'}));
  L.receiptAtAnchorHeight=r(()=>book.receipt({transactionHash:book.snapshot().attempts[0].hash,blockNumber:'0xa',blockHash:'0x'+'33'.repeat(32),status:'0x1'}));
  for(const k of Object.keys(L))if(L[k]&&L[k].then)L[k]=await L[k];
  L.eventsAfterRefusals=book.snapshot().events.length;
  // Capacity.
  const p3=mk();let b3=openLedger(p3,anchor,true);let cap=0;
  try{for(let n=4;n<4+70;n++){b3.record(await sign(n,'op'+n),'op'+n,null,o,scope);cap++;}}catch{L.capacityStoppedAt=cap;}
  L.capacityWriterUsableAfterRefusal=r(()=>b3.snapshot());
  try{b3.close();}catch{}
  L.lockAfterFailedAppend=fs.existsSync(path.join(p3,relay,'writer'));
  // ---------- Reconcile over scripted RPC (height == anchor height, floor 4) ----------
  const R=out.reconcile;
  const pr=mk(),bk=openLedger(pr,anchor,true);
  const blocks=f.blocks;
  function provider({pool=[],hook}={}){const calls=[];let poolReads=0;
    const rpc=async(m,params,signal)=>{calls.push(m);if(hook){const v=await hook(m,params,{poolReads,signal});if(v!==undefined)return v;}
      if(m==='eth_chainId')return '0x7a69';
      if(m==='eth_getBlockByNumber'){const t=params[0];if(t==='0x0')return {hash:f.trusted.genesisHash,number:'0x0'};
        const b=structuredClone(blocks.get(t==='latest'?'10':String(BigInt(t))));return {...b,transactions:[]};}
      if(m==='eth_pendingTransactions'){poolReads++;return structuredClone(typeof pool==='function'?pool(poolReads):pool);}
      throw Error('unexpected '+m);};rpc.calls=calls;return rpc;}
  const txOf=raw=>{const t=e.Transaction.from(raw);return {hash:e.keccak256(raw),from:relay,to:account,nonce:e.toQuantity(t.nonce),type:'0x2',chainId:'0x7a69',value:'0x0',
    input:t.data,gas:e.toQuantity(t.gasLimit),maxFeePerGas:e.toQuantity(t.maxFeePerGas),maxPriorityFeePerGas:e.toQuantity(t.maxPriorityFeePerGas),accessList:[],
    r:t.signature.r,s:t.signature.s,v:e.toQuantity(t.signature.yParity),blockNumber:null};};
  const run=async(name,target,opts={})=>{const t0=Date.now();const p=opts.rpc??provider(opts);
    const res=await reconcile({rpc:p,snapshot:opts.snapshot??bk.snapshot,observation:o,scope,target,...(opts.extra||{})});
    R[name]={reason:res.reason,rows:res.rows.map(x=>x.nonce+':'+x.reason),action:res.action,pendingRelay:res.pendingRelay,executable:res.executable,ms:Date.now()-t0,calls:p.calls?.length};return res;};
  await run('emptyLedgerTarget4',4);
  await run('emptyLedgerTarget7',7);
  await run('windowCap',4+32);
  const a4=await sign(4,'first'),a5=await sign(5,'second'),a6=await sign(6,'third');
  bk.record(a4,'first',null,o,scope);bk.record(a5,'second',null,o,scope);
  await run('recordedButNotInPool_target5',5);
  await run('bothInPool_target5',5,{pool:[txOf(a4),txOf(a5)]});
  await run('onlyHigherInPool_target5',5,{pool:[txOf(a5)]});
  await run('queuedHigherUnrecorded',5,{pool:[txOf(a4),txOf(a5),txOf(a6)]});
  for(const [field,val] of [['gas','0xea61'],['maxPriorityFeePerGas','0x1'],['r','0x'+'01'.repeat(32)],['s','0x'+'01'.repeat(32)],['chainId','0x1'],['type','0x0'],['value','0x1'],['accessList',[{address:account,storageKeys:[]}]]])
    await run('fieldMismatch_'+field,5,{pool:[{...txOf(a4),[field]:val},txOf(a5)]});
  await run('poolEntryBelowFloor',5,{pool:[{...txOf(a4),nonce:'0x3'}]});
  await run('poolEntryWithBlockNumber',5,{pool:[{...txOf(a4),blockNumber:'0xa'}]});
  await run('pool257',5,{pool:Array.from({length:257},(_,i)=>({...txOf(a4),from:'0x'+'11'.repeat(20),hash:'0x'+(i+1).toString(16).padStart(64,'0')}))});
  await run('poolChanges',5,{pool:n=>n===1?[txOf(a4)]:[txOf(a4),txOf(a5)]});
  await run('twoCandidatesSameNonce',5,{pool:[txOf(a4),{...txOf(a4),hash:'0x'+'44'.repeat(32)}]});
  await run('headMovesAfterPool',5,{hook:(m,p,s)=>m==='eth_getBlockByNumber'&&p[0]==='latest'&&s.poolReads>=2?{...structuredClone(blocks.get('10')),hash:'0x'+'99'.repeat(32)}:undefined});
  let appended=false;
  await run('ledgerAppendDuringReconcile',6,{hook:async(m,p,s)=>{if(m==='eth_pendingTransactions'&&s.poolReads===1&&!appended){appended=true;bk.record(a6,'third',null,o,scope);}}});
  await run('copiedSnapshotCallback',5,{snapshot:()=>bk.snapshot()});
  let aborted=false;await run('hangingIgnoresSignal',6,{rpc:Object.assign(async()=>new Promise(()=>{}),{calls:[]}),extra:{callMs:200}});
  await run('hangingHonoursSignal',6,{rpc:Object.assign(async(m,p,signal)=>new Promise(res=>signal.addEventListener('abort',()=>{aborted=true;res(null);})),{calls:[]}),extra:{callMs:200}});
  R.hangingHonoursSignal.aborted=aborted;
  const busy=provider({hook:m=>{if(m==='eth_pendingTransactions'){const t=Date.now();while(Date.now()-t<400){}}}});
  await run('synchronousBlockingProvider',6,{rpc:busy,extra:{budgetMs:100,callMs:100}});
  // restricted() wrapper forwards (method, params) only.
  const {restricted}=require('./local-node-preflight.cjs');let seen='unset';
  await restricted((m,params,signal)=>{seen=signal===undefined?'signal dropped':'signal forwarded';return '0x7a69';})('eth_chainId',[],new AbortController().signal);
  R.restrictedForwardsSignal=seen;
  // Fuzz: random pools and targets never yield anything but blocked/unknown/non-executable.
  let seed=28;const rnd=n=>{seed=(seed*1103515245+12345)%2147483648;return seed%n;};
  const fz={runs:300,bad:0,reasons:{}};const pool=[a4,a5,a6];
  for(let i=0;i<fz.runs;i++){const items=pool.filter(()=>rnd(2)).map(txOf);if(rnd(5)===0&&items[0])items[0].gas='0x1';
    const res=await reconcile({rpc:provider({pool:items}),snapshot:bk.snapshot,observation:o,scope,target:4+rnd(4)});
    if(res.executable!==false||res.pendingRelay!=='unknown'||res.action!=='blocked')fz.bad++;fz.reasons[res.reason]=(fz.reasons[res.reason]||0)+1;}
  out.fuzz=fz;
  bk.close();
  const src=fs.readFileSync(require.resolve('./relay-reconcile.cjs'),'utf8')+fs.readFileSync(require.resolve('./relay-ledger.cjs'),'utf8');
  out.source={transactionsRootChecked:/transactionsRoot/.test(src),receiptsRootChecked:/receiptsRoot/.test(src),hashRecomputedFromProviderFields:false,
    executableTrue:/executable\s*:\s*true/.test(src),clear:/['"]clear(_local)?['"]/.test(src),sendMethods:/sendRaw|eth_send/.test(src)};
}finally{
  out.cleanup=parents.map(p=>{try{execChmod(p);fs.rmSync(p,{recursive:true,force:true});}catch{}return !fs.existsSync(p);});
}
function execChmod(p){spawnSync('chmod',['-R','u+rwX',p]);}
if(OUT)fs.writeFileSync(OUT,JSON.stringify(out,null,2)+'\n');
console.log(JSON.stringify(out,null,1));setTimeout(()=>process.exit(0),50);
})().catch(err=>{console.error('PROBE ERROR',err);process.exit(1);});
