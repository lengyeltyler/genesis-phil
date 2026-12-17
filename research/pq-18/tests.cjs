'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {collect,isCollected}=require('./observe.cjs'),{decide}=require('./decision.cjs'),{fixture,h}=require('./fixtures.cjs');
const checks=[];
async function test(name,fn){await fn();checks.push(name);console.log('PASS '+name);}
function model(){return {observation:{status:'ok',head:{number:'10',hash:h(310),timestamp:'1000'},ancestry:[{slot:0,status:'compatible'},{slot:2,status:'compatible'}],state:{epoch:'0',nonce:'7',relayNonce:'4',configuration:h(1),pending:false,entered:false},inclusion:{status:'orphaned_local'}},operation:{method:'transfer',epoch:'0',nonce:'7',relayNonce:'4',configuration:h(1),digest:h(501),signingSlots:[0,2],validAfter:'999',validUntil:'1100'},intents:{epoch:'0',nonce:'7',coordinatorComplete:true,cancellation:false,signers:[0,2].map(slot=>({slot,revision:'1',floor:{epoch:'0',nonce:'7'},retained:true,available:true,revocation:false,transferDigest:h(501)}))},now:'1000',pendingRelay:'clear_local',relayCoverageUnavailable:false,lowerRelayUnresolved:false};}
(async()=>{
  await test('real MPT proofs derive account and relay state at one block; input preserved',async()=>{const f=await fixture(),before=JSON.stringify(f.trusted),o=await collect(f);assert.equal(o.status,'ok');assert.equal(o.state.nonce,'7');assert.equal(o.state.relayNonce,'4');assert(isCollected(o));assert(Object.isFrozen(o.state));assert.equal(JSON.stringify(f.trusted),before);assert(!Object.isFrozen(f.trusted));assert(f.calls.every(c=>!c.method.includes('mine')&&!c.method.includes('send')));assert(f.calls.filter(c=>c.method==='eth_getProof').every(c=>c.args[2]==='0xa'));});
  await test('wrong genesis refuses evidence after bounded attempts',async()=>{const f=await fixture();f.trusted.genesisHash=h(999);const o=await collect(f);assert.equal(o.status,'unavailable');assert.equal(o.attempts,3);});
  await test('tampered proof claim is rejected',async()=>{const f=await fixture(),rpc=f.rpc;f.rpc=async(m,a)=>{const v=await rpc(m,a);if(m==='eth_getProof')v.balance='0x1';return v;};assert.equal((await collect(f)).status,'unavailable');});
  await test('wrong pinned codehash refuses evidence',async()=>{const f=await fixture();f.trusted.enrollment.verifierCodehash=h(88);assert.equal((await collect(f)).status,'unavailable');});
  await test('higher incompatible branch remains conflict without mining',async()=>{const f=await fixture();f.signerCheckpoints[0].hash=h(987);const o=await collect(f);assert.equal(o.status,'ok');assert.equal(o.ancestry[0].status,'conflict');assert(f.calls.every(c=>c.method!=='evm_mine'));});
  await test('checkpoint above head is regressed',async()=>{const f=await fixture();f.signerCheckpoints[0].number='11';assert.equal((await collect(f)).ancestry[0].status,'regressed');});
  await test('unavailable checkpoint header is not compatibility',async()=>{const f=await fixture();f.blocks.delete('9');assert.equal((await collect(f)).status,'unavailable');});
  await test('moving head bracket retries three times then stops',async()=>{const f=await fixture();let count=0;f.hook=(m,a)=>m==='eth_getBlockByNumber'&&a[0]==='0xa'?{...f.blocks.get('10'),hash:h(600+count++)}:undefined;const o=await collect(f);assert.equal(o.status,'unavailable');assert.equal(o.attempts,3);});
  await test('transient provider error recovers on next attempt',async()=>{const f=await fixture();let first=true;f.hook=()=>{if(first){first=false;throw Error('temporary');}};assert.equal((await collect(f)).attempts,2);});
  await test('read deadline returns unavailable for hanging provider',async()=>{const f=await fixture();f.rpc=()=>new Promise(()=>{});const o=await collect({...f,timeoutMs:5});assert.equal(o.reason,'rpc_timeout');assert.equal(o.attempts,3);});
  await test('stale head cannot be used',async()=>{const f=await fixture();f.now='2000';assert.equal((await collect(f)).reason,'stale_or_future_head');});
  for(const [label,status,success,expected]of [['success',1,true,'included_success_local'],['asset failure',1,false,'included_asset_failed_local'],['outer revert',0,false,'included_reverted_local']])await test('receipt classification: '+label,async()=>{const f=await fixture();f.include(status,success);assert.equal((await collect(f)).inclusion.status,expected);});
  await test('absent receipt and canonical old block remains uncertain',async()=>{const f=await fixture();f.previousInclusion={number:'9',hash:h(309)};assert.equal((await collect(f)).inclusion.status,'missing_after_observation');});
  await test('absent receipt and changed old block is orphaned, prior retained',async()=>{const f=await fixture();f.previousInclusion={number:'9',hash:h(899)};const o=await collect(f);assert.equal(o.inclusion.status,'orphaned_local');assert.deepEqual(o.inclusion.previous,f.previousInclusion);});
  await test('re-inclusion preserves historical inclusion',async()=>{const f=await fixture();f.previousInclusion={number:'9',hash:h(899)};f.include(1);const o=await collect(f);assert.equal(o.inclusion.receipt.hash,h(310));assert.equal(o.inclusion.previous.hash,h(899));});
  await test('receipt beyond captured H refuses instead of mixing snapshots',async()=>{const f=await fixture();f.include(1);f.receipt.blockNumber='0xb';assert.equal((await collect(f)).status,'unavailable');});
  await test('actual collector head-behind observation blocks model despite clear pending fixture',async()=>{const f=await fixture();f.previousInclusion={number:'11',hash:h(311)};const m=model();m.observation=await collect(f);const r=decide(m);assert.equal(r.reason,'head_below_previous_inclusion');assert.equal(r.releaseEligible,false);});
  for(const kind of ['retry','revocation','release'])await test('head below prior inclusion blocks '+kind,()=>{const m=model();m.observation.inclusion.previous={number:'11',hash:h(311)};if(kind==='revocation')m.intents.cancellation=true;if(kind==='release')m.observation.state.nonce='8';const r=decide(m);assert.equal(r.action,'blocked');assert.equal(r.reason,'head_below_previous_inclusion');assert.equal(r.releaseEligible,false);});
  await test('head at prior inclusion does not trigger head-behind guard',()=>{const m=model();m.observation.inclusion.previous={number:'10',hash:h(900)};assert.equal(decide(m).action,'review_exact_retry');});
  await test('malformed prior inclusion is refused',()=>{const m=model();m.observation.inclusion.previous={number:'not-a-number',hash:h(900)};assert.equal(decide(m).reason,'invalid_model_input');});
  for(const mode of ['missing','inherited','null','undefined','zero','true'])await test('coverage refuses '+mode,()=>{
    const x=model();
    delete x.relayCoverageUnavailable;
    if(mode==='inherited')Object.setPrototypeOf(x,{relayCoverageUnavailable:false});
    else if(mode!=='missing')x.relayCoverageUnavailable=({null:null,zero:0,true:true})[mode];
    const d=decide(x);assert.equal(d.reason,'relay_coverage_unavailable');assert(!d.releaseEligible && !d.executable);
  });
  const cases=[
    ['normal orphan offers exact review',x=>{},'review_exact_retry','same_envelope_only'],
    ['unknown evidence blocks',x=>{x.observation.status='unavailable';},'blocked','observation_unavailable'],
    ['branch conflict wins over cancellation and relay advancement',x=>{x.observation.ancestry[0].status='conflict';x.intents.cancellation=true;x.observation.state.relayNonce='5';},'blocked','checkpoint_conflict'],
    ['missing receipt alone blocks',x=>{x.observation.inclusion.status='missing_after_observation';},'blocked','receipt_data_uncertain'],
    ['included success never retries',x=>{x.observation.inclusion.status='included_success_local';x.observation.state.nonce='8';},'wait','already_included_local'],
    ['included asset failure never retries',x=>{x.observation.inclusion.status='included_asset_failed_local';x.observation.state.nonce='8';},'wait','already_included_local'],
    ['outer revert with current wallet recommends revocation',x=>{x.observation.inclusion.status='included_reverted_local';x.observation.state.relayNonce='5';},'review_revocation','outer_transaction_unusable_wallet_authorization_current'],
    ['outer revert with consumed wallet releases provisionally',x=>{x.observation.inclusion.status='included_reverted_local';x.observation.state.nonce='8';},'release_submission_gate_at_H','authorization_invalid_at_H'],
    ['consumed wallet wins over cancellation on old row',x=>{x.observation.state.nonce='8';x.intents.cancellation=true;},'release_submission_gate_at_H','authorization_invalid_at_H'],
    ['configuration change releases only old row',x=>{x.observation.state.configuration=h(2);},'release_submission_gate_at_H','authorization_invalid_at_H'],
    ['expired at H releases without clearing intent',x=>{x.operation.validAfter='900';x.operation.validUntil='999';},'release_submission_gate_at_H','authorization_invalid_at_H'],
    ['wallet behind request blocks',x=>{x.operation.nonce='8';},'blocked','wallet_state_behind_request'],
    ['prepared cancellation restricts to revocation',x=>{x.intents.cancellation=true;},'review_revocation','cancellation_intent'],
    ['signer-only latch restricts to revocation',x=>{x.intents.signers[0].revocation=true;},'review_revocation','cancellation_intent'],
    ['cancellation and advanced relay still only revocation',x=>{x.intents.cancellation=true;x.observation.state.relayNonce='5';},'review_revocation','cancellation_intent'],
    ['missing signer evidence blocks despite index',x=>{x.intents.signers[0].available=false;},'blocked','intent_evidence_incomplete'],
    ['pruned signer evidence blocks despite index',x=>{x.intents.signers[0].retained=false;},'blocked','intent_evidence_incomplete'],
    ['missing coordinator history blocks despite signer',x=>{x.intents.coordinatorComplete=false;},'blocked','intent_evidence_incomplete'],
    ['floor conflict wins over proposed revocation',x=>{x.intents.signers[0].floor.nonce='8';x.intents.cancellation=true;},'blocked','signer_floor_conflict'],
    ['no explained-floor exception',x=>{x.intents.signers[0].floor.nonce='8';},'blocked','signer_floor_conflict'],
    ['lower relay predecessor waits',x=>{x.lowerRelayUnresolved=true;},'wait','relay_predecessor_unresolved'],
    ['relay gap waits',x=>{x.observation.state.relayNonce='3';},'wait','relay_gap'],
    ['relay advanced does not cancel wallet',x=>{x.observation.state.relayNonce='5';},'review_revocation','outer_transaction_unusable_wallet_authorization_current'],
    ['pending unknown blocks',x=>{x.pendingRelay='unknown';},'blocked','relay_conflict'],
    ['pending busy blocks',x=>{x.pendingRelay='busy';},'blocked','relay_conflict'],
    ['same pending original can only retry exact bytes',x=>{x.pendingRelay='known_original';},'review_exact_retry','same_envelope_only'],
    ['cancellation with pending original needs unsupported replacement',x=>{x.pendingRelay='known_original';x.intents.cancellation=true;},'blocked','relay_replacement_unsupported'],
    ['pending control freezes transfer',x=>{x.observation.state.pending=true;},'blocked','pending_control_freezes_transfer'],
    ['account busy blocks',x=>{x.observation.state.entered=true;},'blocked','account_busy'],
    ['future request waits',x=>{x.operation.validAfter='1001';},'wait','not_yet_valid'],
    ['margin boundary accepted',x=>{x.operation.validUntil='1030';},'review_exact_retry','same_envelope_only'],
    ['less than margin waits',x=>{x.operation.validUntil='1029';},'wait','insufficient_retry_window'],
    ['clock advancement consumes margin',x=>{x.now='1071';},'wait','insufficient_retry_window'],
    ['stale observation blocks',x=>{x.now='1200';},'blocked','stale_or_future_observation'],
    ['invalid pending flag fails closed',x=>{x.pendingRelay='free';},'blocked','invalid_model_input'],
    ['missing floor fails closed',x=>{delete x.intents.signers[0].floor;},'blocked','invalid_model_input'],
    ['signer identity mismatch fails closed',x=>{x.intents.signers[1].slot=1;},'blocked','invalid_model_input']
    ,['intent query from another nonce fails closed',x=>{x.intents.nonce='6';},'blocked','invalid_model_input']
    ,['different retained transfer digest blocks retry',x=>{x.intents.signers[0].transferDigest=h(502);},'blocked','transfer_intent_mismatch']
    ,['missing retained transfer digest blocks retry',x=>{x.intents.signers[0].transferDigest=null;},'blocked','transfer_intent_mismatch']
    ,['wrong required signing slots fail closed',x=>{x.operation.signingSlots=[0,1];},'blocked','invalid_model_input']
  ];
  for(const [name,edit,action,reason]of cases)await test(name,()=>{const x=model();edit(x);const before=JSON.stringify(x),d=decide(x);assert.equal(d.action,action);assert.equal(d.reason,reason);assert.equal(d.executable,false);assert.equal(JSON.stringify(x),before);});
  await test('collector output feeds model conservatively with pending unknown',async()=>{const f=await fixture(),o=await collect(f),x=model();x.observation=o;x.operation.configuration=o.state.configuration;x.pendingRelay=o.pendingRelay;assert.equal(decide(x).reason,'relay_conflict');});
  fs.mkdirSync(path.join(__dirname,'results'),{recursive:true});fs.writeFileSync(path.join(__dirname,'results/isolated-tests.json'),JSON.stringify({scope:'Synthetic RPC/header fixtures with real MPT proofs; pure decision cases. No signing, broadcasting, chain lifecycle or production validation.',node:process.version,platform:process.platform,checks,passed:checks.length},null,2)+'\n');console.log('Passed '+checks.length+' isolated checks.');
})().catch(err=>{console.error(err);process.exitCode=1;});
