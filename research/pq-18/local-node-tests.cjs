'use strict';
// Only this test driver mutates a fresh in-process Hardhat network. No endpoint.
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {restricted,preflight}=require('./local-node-preflight.cjs');
const {inspectPending}=require('./local-pending.cjs');
const {collect}=require('./observe.cjs'),{decide}=require('./decision.cjs');
const lab=path.resolve(__dirname,'../pq-01');
process.chdir(lab);
process.env.HARDHAT_NETWORK='hardhat';
process.env.HARDHAT_CONFIG=path.join(lab,'hardhat.config.cjs');
const req=require('node:module').createRequire(path.join(lab,'package.json'));
const e=req('ethers'),hre=req('hardhat');
assert.equal(hre.network.name,'hardhat');
assert(!hre.network.config.forking?.enabled);
const send=(method,...args)=>hre.network.provider.send(method,args);
const read=restricted((m,args)=>send(m,...args));
const traces=[],matrix=[],checks=[];
function check(name,ok) { assert(ok,name); checks.push(name); console.log('PASS',name); }
const word=n=>e.toBeHex(n,32), address=n=>e.toBeHex(n,20);
const block=tag=>read('eth_getBlockByNumber',[tag,false]);
const mine=()=>send('evm_mine');
async function main() {
  const [relay]=await send('eth_accounts');
  const cap=await preflight(read,relay);
  await assert.rejects(read('evm_mine',[]),/unsupported/);
  await assert.rejects(read('eth_sendTransaction',[]),/unsupported/);
  check('preflight before setup, chain 31337 and restricted RPC',cap.chainId==='31337' && cap.head.number==='0x0');
  // Dummy code and storage stand in for enrollment. The account always reverts.
  const names=['key0','key1','key2','epoch','controlNonce','pendingId','pendingConfig','readyAt','entered','spendNonce'];
  const en={slots:Object.fromEntries(names.map((key,i)=>[key,String(i)]))};
  for(const [key,n,code] of [['account',100,'0x60006000fd'],['verifier',101,'0x00'],['token',102,'0x600000']]) {
    en[key]=address(n);
    en[key+'Codehash']=e.keccak256(code);
    await send('hardhat_setCode',en[key],code);
  }
  for(let i=0;i<3;i++) await send('hardhat_setStorageAt',en.account,e.toQuantity(i),word(i+1));
  en.profile=e.keccak256(e.AbiCoder.defaultAbiCoder().encode(['bytes32','bytes32','address','bytes32'],
    [e.id('Phil.PQ.VerifierProfile.v1'),e.id('FIPS205.SLH-DSA-SHA2-128s.pure'),en.verifier,en.verifierCodehash]));
  await mine();
  await send('evm_setAutomine',false);
  const base=await block('latest'), trusted={chainId:'31337',genesisHash:cap.genesis,relay,enrollment:en,abi:[]};
  const checkpoints=b=>[0,2].map(slot=>({slot,number:String(BigInt(b.number)),hash:b.hash}));
  const transfer=(n,price)=>send('eth_sendTransaction',{from:relay,to:en.account,nonce:e.toQuantity(n),
    gasPrice:e.toQuantity(price*1e9),gas:'0x10000',data:'0x1234',value:'0x0'});
  const now=String(BigInt(base.timestamp)+30n);
  let operation=null,configuration;
  async function trace(name,options={},source='EDR') {
    const o=await collect({rpc:read,trusted,signerCheckpoints:checkpoints(base),operation,now,...options});
    if(!configuration && o.status==='ok') configuration=o.state.configuration;
    const d=decide({observation:o,now,operation:{epoch:'0',nonce:'0',configuration,method:'transfer',
      relayNonce:'0',digest:word(501),signingSlots:[0,2],validAfter:String(BigInt(base.timestamp)),validUntil:String(BigInt(now)+600n)},
      intents:{coordinatorComplete:false,cancellation:false,epoch:'0',nonce:'0',signers:[0,2].map(slot=>({
        slot,floor:{epoch:'0',nonce:'0'},revision:'0',available:false,retained:false,revocation:false,transferDigest:null}))},
      pendingRelay:o.pendingRelay,relayCoverageUnavailable:false,lowerRelayUnresolved:true});
    assert.equal(d.executable,false);
    assert.equal(d.action,'blocked');
    traces.push({name,source,status:o.status,reason:o.reason,attempts:o.attempts,head:o.head,
      relayNonce:o.state?.relayNonce,inclusion:o.inclusion?.status,ancestry:o.ancestry,decision:d.reason});
    return o;
  }
  const stable=await trace('stable');
  check('real numbered account and storage proofs at stable H',stable.status==='ok' &&
    stable.head.hash===base.hash && stable.state.relayNonce==='0' && stable.ancestry.every(a=>a.status==='compatible'));
  const snapshot=await send('evm_snapshot');
  const hash=await transfer(0,2);
  operation={hash,digest:word(501),relay,relayNonce:'0',data:'0x1234',method:'transfer',request:{nonce:'0'}};
  await mine();
  const included=await trace('mined outer revert');
  check('actual reverted receipt and transaction agree',included.inclusion?.status==='included_reverted_local' &&
    included.state.relayNonce==='1' && included.state.nonce==='0');
  const prior=included.inclusion.receipt;
  const old=await block('latest');
  const hide=(method,predicate=()=>true)=>(m,args)=>m===method&&predicate(args)?null:read(m,args);
  const missing=await trace('canonical receipt withheld',{previousInclusion:prior,rpc:hide('eth_getTransactionReceipt')},'injected omission');
  check('missing receipt at canonical block blocks',missing.inclusion.status==='missing_after_observation' && traces.at(-1).decision==='receipt_data_uncertain');
  assert(await send('evm_revert',snapshot));
  const behind=await trace('behind inclusion',{previousInclusion:prior,signerCheckpoints:checkpoints(old)});
  check('snapshot rewind puts head below previous inclusion',behind.ancestry.every(a=>a.status==='regressed') &&
    traces.at(-1).decision==='head_below_previous_inclusion');
  await mine();
  const reorg=await trace('alternate block',{previousInclusion:prior});
  check('alternate branch orphans receipt without authorizing retry',reorg.inclusion.status==='orphaned_local' &&
    reorg.head.hash!==old.hash && traces.at(-1).decision==='intent_evidence_incomplete');
  const conflict=await trace('conflicting checkpoints',{previousInclusion:prior,signerCheckpoints:checkpoints(old)});
  check('old branch checkpoints refuse',conflict.ancestry.every(a=>a.status==='conflict') && traces.at(-1).decision==='checkpoint_conflict');
  for(const [name,options,source] of [
    ['pruned checkpoint',{rpc:hide('eth_getBlockByNumber',p=>p[0]===base.number)},'injected missing history'],
    ['unavailable proofs',{rpc:hide('eth_getProof')},'injected unavailable'],
    ['stale head',{now:String(BigInt(now)+200n)},'injected clock'],
    ['wrong code binding',{trusted:{...trusted,enrollment:{...en,accountCodehash:word(9)}}},'injected bad enrollment']
  ]) {
    const o=await trace(name,options,source);
    check(name+' exhausts bounded retries',o.status==='unavailable' && o.attempts===3);
  }
  const wrong=await trace('wrong chain',{trusted:{...trusted,chainId:'1'}},'injected bad enrollment');
  check('chain gate unchanged',wrong.reason==='invalid_input' && wrong.attempts===0);
  // Learn reference hashes on a disposable branch, then rewind the pool.
  const snap=await send('evm_snapshot');
  const originals=[];
  for(const n of [0,1,2]) originals.push(await transfer(n,2));
  assert(await send('evm_revert',snap));
  const scope={trusted,operation,previousInclusion:prior};
  async function inspect(name,rpc=read,source='EDR') {
    const result=await inspectPending(rpc,reorg,scope,originals);
    assert.equal(result.pendingRelay,'unknown');
    assert.equal(result.executable,false);
    assert.deepEqual(result.rows.map(r=>r.nonce),[0,1,2]);
    assert(result.rows.every(r=>r.action==='blocked'));
    matrix.push({name,source,...result});
    return result;
  }
  const all=(r,reason)=>r.rows.every(x=>x.reason===reason);
  check('missing locally is never clear',all(await inspect('empty'),'missing_local'));
  assert.equal(await transfer(2,2),originals[2]);
  const gap=await inspect('queued target');
  check('pending count equals mined with nonce 2 present',gap.pending[0]==='0' && gap.rows[2].reason==='occupied_local');
  assert.equal(await transfer(0,2),originals[0]);
  const gap1=await inspect('missing predecessor 1');
  check('partial contiguous prefix',gap1.pending[0]==='1' && gap1.rows[1].reason==='missing_local');
  assert.equal(await transfer(1,2),originals[1]);
  const full=await inspect('all occupied');
  check('all original hashes visible locally',full.pending[0]==='3' && all(full,'occupied_local'));
  const reference=await read('eth_pendingTransactions',[]);
  const mixed=await inspectPending(read,reorg,{...scope,trusted:{...trusted,relay:en.token}},originals);
  check('wrong relay binding refused',all(mixed,'pool_evidence_unavailable'));
  const copied=await inspectPending(read,structuredClone(reorg),scope,originals);
  check('copied observation lacks provenance',all(copied,'pool_evidence_unavailable'));
  const alter=fn=>(m,args)=>m==='eth_pendingTransactions'?fn():read(m,args);
  check('count without entries stays blocked',all(await inspect('omitted list entries',alter(()=>[]),
    'injected empty list'),'count_without_entry'));
  check('duplicate hashes are invalid evidence',all(await inspect('duplicate',alter(()=>[...reference,reference[0]]),
    'injected duplicate'),'pool_evidence_unavailable'));
  check('oversized pool is unavailable',all(await inspect('oversized',alter(()=>Array(257).fill(reference[0])),
    'injected size'),'pool_evidence_unavailable'));
  let sequence=0;
  check('entries disappearing between samples block',all(await inspect('changed list',
    alter(()=>++sequence===1?reference:[]),'injected second omission'),'pool_changed'));
  let samples=0;
  const changed=await inspect('replacement between samples',async(m,args)=>{
    const answer=await read(m,args);
    if(m==='eth_pendingTransactions' && ++samples===1)
      for(const n of [0,1,2]) await transfer(n,4);
    return answer;
  });
  check('two node samples disagree on each candidate',samples===2 && all(changed,'competing_views'));
  check('same nonce replacements visible',all(await inspect('replaced'),'different_candidate'));
  const ambiguous=await inspect('two candidates per slot',async(m,args)=>{
    const answer=await read(m,args);
    return m==='eth_pendingTransactions'?[...answer,...reference]:answer;
  },'injected union of real lists');
  check('ambiguous lists block every slot',all(ambiguous,'ambiguous_candidates'));
  const noPool=await inspect('list unavailable',hide('eth_pendingTransactions'),'injected omission');
  check('unsupported pool evidence blocks all slots',all(noPool,'pool_evidence_unavailable'));
  let mined=false;
  const moved=await inspect('mine during sampling',async(m,args)=>{
    const answer=await read(m,args);
    if(!mined && m==='eth_pendingTransactions') { await mine(); mined=true; }
    return answer;
  });
  check('mid-sample head advance refuses every slot',mined && all(moved,'pool_evidence_unavailable'));
  check('old H rejected after mining',all(await inspect('head changed'),'pool_evidence_unavailable'));
  const advanced=await trace('replacement transactions mined');
  const consumed=await inspectPending(read,advanced,{...scope,previousInclusion:null},originals);
  matrix.push({name:'consumed',source:'EDR',...consumed});
  check('mined relay nonces do not consume wallet authorization',all(consumed,'nonce_consumed') &&
    advanced.state.nonce==='0' && advanced.state.relayNonce==='3' && !consumed.executable);
  assert.equal(samples,2);
  assert(matrix.every(row=>row.executable===false && row.pendingRelay==='unknown' &&
    row.rows.length===3 && row.rows.every(slot=>slot.action==='blocked')));
  const report={passed:checks.length,checks,genesis:cap.genesis,traces,matrix,
    scope:'In-process local EDR, dummy code and storage, synthetic checkpoints and incomplete intents. No wallet signing, readiness or public chain.'};
  fs.writeFileSync(path.join(__dirname,'results/local-node-tests.json'),JSON.stringify(report,null,2)+'\n');
}
main().catch(err=>{console.error(err.stack);process.exitCode=1;});
