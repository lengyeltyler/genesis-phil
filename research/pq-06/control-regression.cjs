// Adapted PQ-05 regression suite for the shared-guard PQ-06 control base.
// Run from pq-01; all networks and keys are local test fixtures.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('package.json')),solc=req('solc'),hre=req('hardhat');
const E=require('./encoding.cjs'),V1=require('../pq-03/encoding.cjs'),{e,Z}=E,root=__dirname,cap=16777216n;
const stringify=x=>JSON.stringify(x,(_,v)=>typeof v==='bigint'?v.toString():v,2);
async function main(){
 const sources={};for(const [file,dir] of [['ControlV6Study.sol',root],['SLH128sV5Study.sol',path.join(root,'../pq-05')],['ControlStudy.sol',path.join(root,'../pq-03')],['SLH128sScratchStudy.sol',process.cwd()]])sources[file]={content:fs.readFileSync(path.join(dir,file),'utf8')};
 const compiled=JSON.parse(solc.compile(JSON.stringify({language:'Solidity',sources,settings:{viaIR:true,optimizer:{enabled:true,runs:200},evmVersion:'cancun',outputSelection:{'*':{'*':['abi','evm.bytecode.object','evm.deployedBytecode.object']}}}})));
 assert(!(compiled.errors||[]).some(x=>x.severity==='error'),stringify(compiled.errors));
 const provider=new e.BrowserProvider(hre.network.provider),signer=await provider.getSigner(),from=await signer.getAddress();
 const artifact=name=>Object.values(compiled.contracts).map(x=>x[name]).find(Boolean);
 const factory=name=>{const a=artifact(name);return new e.ContractFactory(a.abi,a.evm.bytecode.object,signer);};
 async function deploy(name,args=[]){const c=await factory(name).deploy(...args);await c.waitForDeployment();return c;}
 const now=async()=>Number((await hre.network.provider.send('eth_getBlockByNumber',['latest',false])).timestamp);
 async function at(t){await hre.network.provider.send('evm_setNextBlockTimestamp',[t]);await hre.network.provider.send('evm_mine');}
 async function send(c,m,args){const hash=await hre.network.provider.send('eth_sendTransaction',[{from,to:c.target,data:c.interface.encodeFunctionData(m,args),gas:e.toQuantity(cap)}]);const r=await hre.network.provider.send('eth_getTransactionReceipt',[hash]);assert.equal(r.status,'0x1');return Number(r.gasUsed);}
 const checks=[];async function rejects(label,fn,reason){let error;try{await fn();}catch(err){error=err;}assert(error,label);if(reason)assert.equal(error.reason,reason,label);checks.push({label,reason:reason||error.reason||'revert'});}
 const deny=(c,m,args,label,reason)=>rejects(label,()=>c[m].staticCall(...args,{gasLimit:cap}),reason);
 const mock=await deploy('MockV6Verifier'),mockHash=e.keccak256(await provider.getCode(mock.target)),keys=tag=>[0,1,2].map(i=>e.id(tag+':'+i));
 async function fresh(version=2,tag='old'){const k=keys(tag),c=await deploy(version===2?'ControlV6Study':'ControlStudy',version===2?[mock.target,mockHash,k]:[mock.target,k]);return {c,k,enc:version===2?E:V1,version};}
 const hdr=async a=>({epoch:await a.c.epoch(),nonce:await a.c.controlNonce(),validAfter:(await now())-1,validUntil:(await now())+600,previous:await a.c.pendingId()});
 async function env(a){return {chain:31337,account:a.c.target,profile:await a.c.profile(),keys:await Promise.all([0,1,2].map(i=>a.c.keys(i)))};}
 async function proposeArgs(a,next,slots=[0,1],h){h=h||await hdr(a);const en=await env(a),d=a.enc.change(en,h,next).digest;assert.equal(await a.c.changeDigest(h,next),d);return [h,next,slots,slots.map(i=>a.enc.mock(en.keys[i],d,a.enc.controlContext)),next.map((k,i)=>a.enc.mock(k,a.enc.possession(d,i),a.enc.popContext))];}
 async function controlArgs(a,action,slots=[0,1],h){h=h||await hdr(a);const en=await env(a),d=a.enc[action](en,h).digest;assert.equal(await a.c[action+'Digest'](h),d);return [h,slots,slots.map(i=>a.enc.mock(en.keys[i],d,a.enc.controlContext))];}
 const results={date:new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago'}).format(new Date()),scope:'no-assets research, local Osaka; Cancun bytecode',node:process.version,solc:solc.version(),hardhat:req('hardhat/package.json').version,source_hashes:Object.fromEntries(Object.entries(sources).map(([k,v])=>[k,e.sha256(Buffer.from(v.content))])),baseline:[],fixes:[],races:[],real_crypto:{},checks};
 // Reproduce R1: copied/compromised quorum has full authority; no single-key veto.
 for(const version of [1,2]){
  const a=await fresh(version,'R1-'+version),next=keys('attacker-'+version);
  await send(a.c,'propose',await proposeArgs(a,next));
  await deny(a.c,'cancel',await controlArgs(a,'cancel',[2,2]),'R1 duplicate single key v'+version,'quorum');
  const falsePair=await controlArgs(a,'cancel',[2,0]);falsePair[2][1]=Z;
  await deny(a.c,'cancel',falsePair,'R1 one honest key plus forgery v'+version,'signature');
  await at(Number(await a.c.readyAt()));await send(a.c,'finalize',[await a.c.pendingId(),next]);assert.equal(await a.c.keys(0),next[0]);
  results.baseline.push({case:'R1',version,attacker_quorum_can_activate:true});
 }
 // R2: continuously frozen replacement-only race with two actors, then an explicit cancel gap.
 for(const version of [1,2]){
  const a=await fresh(version,'R2-'+version),start=await now();let replacements=0;
  await send(a.c,'propose',await proposeArgs(a,keys('honest-first-'+version),[0,2]));
  for(let round=0;round<20;round++){
   const id=await a.c.pendingId(),deadline=Number(await a.c.readyAt());await at(deadline-60);
   const slots=round%2?[0,2]:[0,1],next=keys('race-'+version+'-'+round);
   await send(a.c,'propose',await proposeArgs(a,next,slots));assert.equal(await a.c.transfersFrozen(),true);assert(Number(await a.c.readyAt())>deadline);
   await deny(a.c,'finalize',[id,next],'R2 replaced ID v'+version+' round '+round,'pending');replacements++;
  }
  assert.equal(await a.c.epoch(),0n);const elapsed=(await now())-start;
  await send(a.c,'cancel',await controlArgs(a,'cancel',[0,2]));assert.equal(await a.c.transfersFrozen(),false);
  results.races.push({version,replacements,elapsed_seconds:elapsed,activations:0,continuously_frozen_during_replacements:true,cancel_clears_freeze:true,authority_policy:'unchanged; quorum compromise remains outside protection'});
 }
 // R3: PQ-03 accepts a far-future bundle, PQ-05 rejects its width.
 const old=await fresh(1,'R3'),long=await hdr(old);long.validUntil=(1n<<64n)-1n;
 const stored=await proposeArgs(old,keys('R3-next'),[0,1],long);await at((await now())+5*365*86400);await send(old.c,'propose',stored);
 results.baseline.push({case:'R3',accepted_after_five_years:true});
 const a=await fresh(2,'fixes'),wide=await hdr(a);wide.validUntil=(1n<<64n)-1n;
 await deny(a.c,'propose',await proposeArgs(a,keys('wide'),[0,1],wide),'F2 unbounded window rejected','window too wide');
 const t=await now(),exact={...(await hdr(a)),validAfter:t,validUntil:t+3600};await a.c.propose.staticCall(...await proposeArgs(a,keys('exact-window'),[0,1],exact),{gasLimit:cap});
 await deny(a.c,'propose',await proposeArgs(a,keys('too-wide'),[0,1],{...exact,validUntil:t+3601}),'F2 3601 seconds rejected','window too wide');
 await deny(a.c,'propose',await proposeArgs(a,keys('reversed'),[0,1],{...exact,validUntil:t-1}),'F2 reversed window','window');
 await deny(a.c,'propose',await proposeArgs(a,keys('future'),[0,1],{...exact,validAfter:t+1}),'F2 not yet valid','window');
 const waiting=await proposeArgs(a,keys('waiting')),before=await a.c.controlNonce();
 const invalidation=await controlArgs(a,'invalidate');
 await deny(a.c,'invalidateNonce',await controlArgs(a,'invalidate',[0,0]),'F2 invalidation needs distinct quorum','quorum');
 await send(a.c,'invalidateNonce',invalidation);assert.equal(await a.c.controlNonce(),before+1n);assert.equal(await a.c.transfersFrozen(),false);
 await deny(a.c,'propose',waiting,'F2 withheld bundle revoked without freeze','sequence');
 await deny(a.c,'invalidateNonce',invalidation,'F2 invalidation replay','sequence');
 // Pending invalidation cannot silently cancel or delay a previously accepted change.
 const next=keys('pending');await send(a.c,'propose',await proposeArgs(a,next));
 const pending=await a.c.pendingId(),due=await a.c.readyAt(),config=await a.c.pendingConfig(),pendingCancel=await controlArgs(a,'cancel');
 await deny(a.c,'invalidateNonce',pendingCancel,'F2 cancel signatures cannot invalidate','signature');
 await send(a.c,'invalidateNonce',await controlArgs(a,'invalidate'));
 assert.equal(await a.c.pendingId(),pending);assert.equal(await a.c.readyAt(),due);assert.equal(await a.c.pendingConfig(),config);assert.equal(await a.c.transfersFrozen(),true);
 await deny(a.c,'cancel',pendingCancel,'F2 stale pending cancel revoked','sequence');
 await at(Number(due)-1);await deny(a.c,'finalize',[pending,next],'one second early','delay');
 await at(Number(due));await deny(a.c,'finalize',[pending,keys('mismatched')],'finalize exact configuration coverage','configuration');
 await send(a.c,'finalize',[pending,next]);assert.equal(await a.c.epoch(),1n);
 results.fixes.push({case:'F2',max_window_seconds:3600,exact_width_accepted:true,invalidation_without_pending_does_not_freeze:true,pending_invalidation_preserves_id_configuration_deadline:true});
 // R4 before and after: codeless target succeeds only in PQ-03.
 const absent='0x000000000000000000000000000000000000bEEF';
 const bad=await deploy('ControlStudy',[absent,keys('absent')]);results.baseline.push({case:'R4',codeless_deployment_succeeded:true,pinned_hash:await bad.codehash()});
 const b={c:bad,k:keys('absent'),enc:V1};const badArgs=await proposeArgs(b,keys('absent-next'));
 await deny(bad,'propose',badArgs,'R4 absent verifier action fails');
 const code=await provider.getCode(mock.target);await hre.network.provider.send('hardhat_setCode',[absent,code]);
 await deny(bad,'propose',badArgs,'R4 late deployment cannot repair pin','codehash');
 const empty='0x000000000000000000000000000000000000CAFE';
 for(const [v,h,label,reason] of [[empty,Z,'F3 absent verifier rejected','verifier absent'],[from,e.keccak256('0x'),'F3 EOA rejected','verifier absent'],[mock.target,Z,'F3 mismatched expected hash rejected','verifier hash']]){
  const tx=await factory('ControlV6Study').getDeployTransaction(v,h,keys('constructor'));
  await rejects(label,()=>provider.call({...tx,gasLimit:cap}),reason);
 }
 results.fixes.push({case:'F3',checks:['no code','EOA','wrong expected hash'],limitation:'expected hash is an explicit deployer input, not certification or an approved-profile registry'});
 // R5 fail-closed behavior reproduced, without introducing a bypass.
 const pin=await fresh(2,'pin');await send(pin.c,'propose',await proposeArgs(pin,keys('pin-next')));
 await hre.network.provider.send('hardhat_setCode',[mock.target,code+'00']);
 await deny(pin.c,'cancel',await controlArgs(pin,'cancel'),'R5 changed code blocks cancel','codehash');
 await at(Number(await pin.c.readyAt()));await deny(pin.c,'finalize',[await pin.c.pendingId(),keys('pin-next')],'R5 changed code blocks finalize','codehash');
 await hre.network.provider.send('hardhat_setCode',[mock.target,code]);
 results.baseline.push({case:'R5',trigger:'hardhat_setCode laboratory mutation',unchanged_fail_closed:true});
 // Real verifier comparison, including explicit low-bit cleanup.
 const real=await deploy('SLH128sV5Study'),prior=await deploy('SLH128sScratchStudy'),fixtures=JSON.parse(fs.readFileSync('results/public-fixtures.json'));
 let comparisons=0;
 for(const s of fixtures.samples){const args=['0x'+s.pk,'0x'+fixtures.message,'0x'+s.sig,'0x'+fixtures.context];assert.equal(await real.verify(...args,{gasLimit:cap}),true);assert.equal(await prior.verify(...args,{gasLimit:cap}),true);comparisons++;
  for(const len of [7855,7857]){const sig=Buffer.concat([Buffer.from(s.sig,'hex'),Buffer.from([0])]).subarray(0,len);assert.equal(await real.verify(args[0],args[1],sig,args[3],{gasLimit:cap}),false);comparisons++;}}
 // Mechanical opcode gate on executable code, excluding compiler CBOR metadata and PUSH data.
 const runtime=Buffer.from((await provider.getCode(real.target)).slice(2),'hex'),meta=runtime.readUInt16BE(runtime.length-2),end=runtime.length-meta-2;
 assert(end>0 && runtime[end]>=0xa0 && runtime[end]<=0xbf);const counts={};
 for(let pc=0;pc<end;pc++){const op=runtime[pc];counts[op]=(counts[op]||0)+1;if(op>=0x60&&op<=0x7f)pc+=op-0x5f;}
 const forbidden={49:'BALANCE',59:'EXTCODESIZE',60:'EXTCODECOPY',63:'EXTCODEHASH',84:'SLOAD',85:'SSTORE',92:'TLOAD',93:'TSTORE',240:'CREATE',241:'CALL',242:'CALLCODE',244:'DELEGATECALL',245:'CREATE2',255:'SELFDESTRUCT'};
 for(const [op,name]of Object.entries(forbidden))assert(!counts[op],name+' forbidden in verifier');assert(counts[250]>0);
 results.opcode_gate={runtime_codehash:e.keccak256(runtime),runtime_bytes:runtime.length,executable_bytes:end,staticcall_sites:counts[250],forbidden_opcodes_absent:Object.values(forbidden),limitation:'opcode presence alone does not prove STATICCALL target or functional correctness; source uses only SHA-256 precompile 0x02'};
 // Actual SLH signatures for v2 revoke/rotate; keys never leave process memory or enter reports.
 const sph=(await import(req.resolve('@noble/post-quantum/slh-dsa.js'))).slh_dsa_sha2_128s,pairs=Array.from({length:6},()=>sph.keygen());
 try{
  const pub=pairs.map(p=>e.hexlify(p.publicKey)),hash=e.keccak256(await provider.getCode(real.target));
  const c=await deploy('ControlV6Study',[real.target,hash,pub.slice(0,3)]),r={c,enc:E};
  const sign=(i,d,ctx=E.controlContext)=>e.hexlify(sph.sign(e.getBytes(d),pairs[i].secretKey,{context:e.toUtf8Bytes(ctx)}));
  async function realProposal(){const h=await hdr(r),en=await env(r),next=pub.slice(3),v=E.change(en,h,next);return {en,h,next,v,args:[h,next,[1,2],[sign(1,v.digest),sign(2,v.digest)],next.map((_,i)=>sign(i+3,E.possession(v.digest,i),E.popContext))]};}
  const abandoned=await realProposal(),ih=await hdr(r),ie=await env(r),iv=E.invalidate(ie,ih);
  const isa=[sign(1,iv.digest),sign(2,iv.digest)];assert.equal(await c.invalidateDigest(ih),iv.digest);
  const revokeGas=await send(c,'invalidateNonce',[ih,[1,2],isa]);assert.equal(await c.transfersFrozen(),false);
  await deny(c,'propose',abandoned.args,'real SLH revoked bundle','sequence');
  const ready=await realProposal(),wrong=V1.change(ready.en,ready.h,ready.next).digest;
  const wrongArgs=[...ready.args];wrongArgs[3]=[sign(1,wrong,V1.controlContext),sign(2,wrong,V1.controlContext)];
  await deny(c,'propose',wrongArgs,'v1 approvals rejected by v2','signature');
  for(const len of [7855,7857]){const bad=[...ready.args],sigs=[...bad[3]];sigs[0]=e.hexlify(Buffer.concat([Buffer.from(e.getBytes(sigs[0])),Buffer.from([0])]).subarray(0,len));bad[3]=sigs;await deny(c,'propose',bad,'real signature length '+len,'signature');}
  const gas=await send(c,'propose',ready.args),id=await c.pendingId();await at(Number(await c.readyAt()));const finalGas=await send(c,'finalize',[id,ready.next]);assert.equal(await c.epoch(),1n);assert.equal(await c.keys(0),ready.next[0]);
  results.real_crypto={fixture_comparisons:comparisons,nonce_invalidation_gas:revokeGas,proposal_gas:gas,finalization_gas:finalGas,missing_slot:0,authorizers:[1,2]};
  const vectors=[{name:'propose',environment:ready.en,header:ready.h,next:ready.next,...ready.v},{name:'invalidate',environment:ie,header:ih,...iv}];
  const pendingHeader={...ready.h,nonce:BigInt(ready.h.nonce)+1n,previous:id};vectors.push({name:'replace',environment:ready.en,header:pendingHeader,next:ready.next,...E.change(ready.en,pendingHeader,ready.next)},{name:'cancel',environment:ready.en,header:pendingHeader,...E.cancel(ready.en,pendingHeader)});
  fs.writeFileSync(path.join(root,'results/control-regression-vectors.json'),stringify(vectors)+'\n');
 }finally{for(const p of pairs)p.secretKey.fill(0);}
 fs.writeFileSync(path.join(root,'results/control-regression.json'),stringify(results)+'\n');console.log(stringify({rejection_checks:checks.length,baseline:results.baseline,fixes:results.fixes,races:results.races,real_crypto:results.real_crypto,opcode_gate:results.opcode_gate}));
}
main().catch(err=>{console.error(err);process.exitCode=1;});
