'use strict';
// Claude review 27: independent scripted-RPC probe of local-pending.cjs.
// Mock provider over the repository's synthetic MPT fixture (relay nonce 4 at head 10).
// Not EDR evidence. No network, keys, signing or transactions.
const assert=require('node:assert/strict'),fs=require('node:fs');
const {collect}=require('./observe.cjs'),{fixture,h}=require('./fixtures.cjs');
const {inspectPending}=require('./local-pending.cjs');
const OUT=process.argv[2];
const q=n=>'0x'+BigInt(n).toString(16);
const REASONS=new Set(['missing_local','occupied_local','competing_views','different_candidate','ambiguous_candidates',
  'count_without_entry','pool_changed','nonce_consumed','pool_evidence_unavailable']);
const out={scope:'Scripted mock RPC over synthetic MPT fixture (relay nonce 4). Not EDR.',cases:{}};
function shape(r){return {executable:r.executable,pendingRelay:r.pendingRelay,reasons:r.rows.map(x=>x.reason),
  nonces:r.rows.map(x=>x.nonce),actions:[...new Set(r.rows.map(x=>x.action))],mined:r.mined,pending:r.pending};}
(async()=>{
  const f=await fixture();
  const o=await collect(f);
  assert.equal(o.status,'ok');assert.equal(o.state.relayNonce,'4');
  const scope={trusted:f.trusted,operation:f.operation,previousInclusion:null};
  const refs=[h(700),h(701),h(702)];
  const relay=f.trusted.relay;
  // Pool and count model controlled per case.
  function provider({mined=4n,latest,pending,pool=[],numbered,hook}={}){
    const calls=[];let poolReads=0,countReads=0;
    const rpc=async(m,args)=>{
      calls.push(m);
      if(hook){const v=await hook(m,args,{poolReads,countReads});if(v!==undefined)return v;}
      if(m==='eth_getTransactionCount'){countReads++;const tag=args[1];
        if(tag==='latest')return q(latest??mined);if(tag==='pending')return q(typeof pending==='function'?pending(countReads):(pending??mined));
        return numbered??q(mined);}
      if(m==='eth_pendingTransactions'){poolReads++;return structuredClone(typeof pool==='function'?pool(poolReads):pool);}
      return f.rpc(m,args);
    };
    rpc.calls=calls;return rpc;
  }
  const tx=(nonce,hash,extra={})=>({from:relay,nonce:q(nonce),hash,blockNumber:null,to:'0x'+'00'.repeat(20),input:'0x',...extra});
  async function run(name,p,opts={}){
    const t0=Date.now();
    const r=await inspectPending(p,opts.observation??o,opts.scope??scope,opts.expected??refs);
    out.cases[name]={...shape(r),ms:Date.now()-t0,calls:p.calls?.length,methods:p.calls?[...new Set(p.calls)]:undefined,...(opts.note?{note:opts.note}:{})};
    return r;
  }
  // A. Fixed three-slot limit with relay nonce 4.
  await run('relayNonce4_emptyPool',provider());
  await run('relayNonce4_targets4and5_inPool_pending6',provider({pending:6n,pool:[tx(4,h(800)),tx(5,h(801))]}),
    {note:'entries at nonce 4 and 5 are outside slots 0..2 and are not reported at all'});
  await run('relayNonce4_gapAt5_queued6',provider({pool:[tx(6,h(802))]}),{note:'queued nonce 6 with pending==mined; invisible'});
  await run('entryBelowMined',provider({pool:[tx(2,h(803))]}));
  // B. Count and head consistency.
  await run('latestDiffersFromNumbered',provider({latest:5n}));
  await run('pendingBelowMined',provider({pending:3n}));
  await run('pendingChangesBetweenSamples',provider({pending:n=>n<=3?5n:6n}));
  await run('leadingZeroCount',provider({numbered:'0x04'}));
  await run('headMovesAfterFirstSample',provider({hook:(m,a,s)=>m==='eth_getBlockByNumber'&&a[0]==='latest'&&s.poolReads>=1?
    {...structuredClone(f.blocks.get('10')),hash:h(999)}:undefined}));
  await run('pendingEntryWithBlockNumber',provider({pool:[tx(4,h(804),{blockNumber:'0xa'})]}));
  await run('pool257',provider({pool:Array.from({length:257},(_,i)=>({...tx(9,h(900+i)),from:'0x'+'11'.repeat(20)}))}));
  await run('otherSenderOnly',provider({pool:[{...tx(0,refs[0]),from:'0x'+'11'.repeat(20)}]}));
  // C. Provenance and inputs.
  await run('copiedObservation',provider(),{observation:structuredClone(o)});
  const o2=await collect({...f,operation:null});
  await run('observationFromDifferentScope',provider(),{observation:o2});
  await run('expectedDuplicateRefs',provider(),{expected:[refs[0],refs[0],refs[2]]});
  await run('expectedTwoRefs',provider(),{expected:refs.slice(0,2)});
  // D. Timeouts: per-call 2 s; no overall deadline; cannot cancel provider work.
  let inflight=0,settled=0;
  await run('hangingPool',provider({hook:m=>m==='eth_pendingTransactions'?new Promise(()=>{inflight++;}):undefined}));
  out.cases.hangingPool.unresolvedProviderPromises=inflight;
  const slow=ms=>provider({hook:async m=>{await new Promise(r=>setTimeout(r,ms));settled++;return undefined;}});
  await run('slow1900msEveryCall',slow(1900),{note:'each call under the 2 s per-call deadline'});
  await run('minedCountContradictsProof',provider({mined:0n}),{note:'node count 0 vs proof relay nonce 4'});
  // F. Randomized fuzz: outputs never executable, never clear, always blocked.
  let seed=27;const rnd=n=>{seed=(seed*1103515245+12345)%2147483648;return seed%n;};
  const fuzz={runs:400,executable:0,notUnknown:0,notBlocked:0,unknownReason:0,reasons:{}};
  for(let i=0;i<fuzz.runs;i++){
    const pool=Array.from({length:rnd(6)},()=>tx(rnd(8),[refs[0],refs[1],refs[2],h(1000+rnd(5))][rnd(4)],rnd(10)===0?{blockNumber:'0x1'}:{}));
    const p=provider({pending:BigInt(4+rnd(4)),latest:rnd(15)===0?5n:4n,pool:rnd(4)===0?(n=>n===1?pool:pool.slice(1)):pool});
    const r=await inspectPending(p,o,scope,refs);
    if(r.executable!==false)fuzz.executable++;if(r.pendingRelay!=='unknown')fuzz.notUnknown++;
    if(!r.rows.every(x=>x.action==='blocked'))fuzz.notBlocked++;
    for(const x of r.rows){if(!REASONS.has(x.reason))fuzz.unknownReason++;fuzz.reasons[x.reason]=(fuzz.reasons[x.reason]||0)+1;}
  }
  out.fuzz=fuzz;
  const src=fs.readFileSync(require.resolve('./local-pending.cjs'),'utf8');
  out.source={mentionsClear:/['"]clear['"]/.test(src),executableTrue:/executable\s*:\s*true/.test(src),
    methods:[...src.matchAll(/'(eth_[A-Za-z]+)'/g)].map(x=>x[1]).filter((v,i,a)=>a.indexOf(v)===i)};
  if(OUT)fs.writeFileSync(OUT,JSON.stringify(out,null,2)+'\n');
  console.log(JSON.stringify(out,null,1));
  setTimeout(()=>process.exit(0),50);
})().catch(e=>{console.error('PROBE ERROR',e);process.exit(1);});
