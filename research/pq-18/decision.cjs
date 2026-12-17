'use strict';
// Pure planning model only: decisions are NOT capabilities to sign or send.
const assert=require('node:assert/strict');
const {uint,word,freeze}=require('./proofs.cjs');
const INCLUSIONS=new Set(['not_observed','included_success_local','included_asset_failed_local','included_reverted_local','missing_after_observation','orphaned_local']);
function decide(input){
  const out=(action,reason,extra={})=>freeze({schema:'Phil.PQ18.Decision.v1',executable:false,action,reason,releaseEligible:false,...extra});
  try{
    const {observation:o,operation:p,intents:i,now,pendingRelay,lowerRelayUnresolved}=input;
    // Only a negative input. Missing coverage cannot authorize or release anything.
    if(!Object.hasOwn(input,'relayCoverageUnavailable') || input.relayCoverageUnavailable!==false)
      return out('blocked','relay_coverage_unavailable');
    if(!o||o.status!=='ok')return out('blocked','observation_unavailable');
    uint(now,64);uint(o.head.timestamp,64);uint(o.head.number);word(o.head.hash);
    const s=o.state;for(const k of ['epoch','nonce','relayNonce'])uint(s[k]);word(s.configuration);
    assert(typeof s.pending==='boolean'&&typeof s.entered==='boolean');
    for(const k of ['epoch','nonce','relayNonce','validAfter','validUntil'])uint(p[k]);word(p.configuration);word(p.digest);
    assert(Array.isArray(p.signingSlots)&&p.signingSlots.length===2&&new Set(p.signingSlots).size===2&&p.signingSlots.every(x=>[0,1,2].includes(x)));
    assert(['transfer','revokeSpend'].includes(p.method));assert(BigInt(p.validAfter)<=BigInt(p.validUntil)&&BigInt(p.validUntil)-BigInt(p.validAfter)<=3600n);
    assert(INCLUSIONS.has(o.inclusion.status));assert(['clear_local','known_original','busy','unknown'].includes(pendingRelay));assert(typeof lowerRelayUnresolved==='boolean');
    assert(Array.isArray(o.ancestry)&&o.ancestry.length>=2&&o.ancestry.length<=3);assert.equal(new Set(o.ancestry.map(x=>x.slot)).size,o.ancestry.length);
    for(const a of o.ancestry)assert([0,1,2].includes(a.slot)&&['compatible','conflict','regressed'].includes(a.status));
    assert(p.signingSlots.every(slot=>o.ancestry.some(a=>a.slot===slot)));
    if(BigInt(now)<BigInt(o.head.timestamp)||BigInt(now)-BigInt(o.head.timestamp)>120n)return out('blocked','stale_or_future_observation');
    if(o.inclusion.previous!==undefined&&o.inclusion.previous!==null){uint(o.inclusion.previous.number);word(o.inclusion.previous.hash);if(BigInt(o.head.number)<BigInt(o.inclusion.previous.number))return out('blocked','head_below_previous_inclusion');}
    if(o.ancestry.some(a=>a.status!=='compatible'))return out('blocked','checkpoint_conflict');
    if(o.inclusion.status==='missing_after_observation')return out('blocked','receipt_data_uncertain');
    const invalid=BigInt(s.epoch)>BigInt(p.epoch)||s.configuration!==p.configuration||(s.epoch===p.epoch&&BigInt(s.nonce)>BigInt(p.nonce))||BigInt(o.head.timestamp)>BigInt(p.validUntil);
    if(['included_success_local','included_asset_failed_local'].includes(o.inclusion.status))return out('wait','already_included_local',{releaseEligible:invalid});
    // Eligibility pertains only to this old row; it never authorizes a new operation.
    if(invalid)return out('release_submission_gate_at_H','authorization_invalid_at_H',{releaseEligible:true});
    if(BigInt(s.epoch)<BigInt(p.epoch)||BigInt(s.nonce)<BigInt(p.nonce))return out('blocked','wallet_state_behind_request');
    assert(i&&typeof i.coordinatorComplete==='boolean'&&typeof i.cancellation==='boolean'&&Array.isArray(i.signers));
    assert.equal(i.epoch,p.epoch);assert.equal(i.nonce,p.nonce);
    assert.equal(i.signers.length,o.ancestry.length);assert.deepEqual(i.signers.map(x=>x.slot).sort(),o.ancestry.map(x=>x.slot).sort());
    for(const x of i.signers){uint(x.floor.epoch);uint(x.floor.nonce);uint(x.revision);assert(typeof x.retained==='boolean'&&typeof x.revocation==='boolean'&&typeof x.available==='boolean');if(x.transferDigest!==null)word(x.transferDigest);}
    if(!i.coordinatorComplete||i.signers.some(x=>!x.available||!x.retained))return out('blocked','intent_evidence_incomplete');
    const cancellation=i.cancellation||i.signers.some(x=>x.revocation);
    if(i.signers.some(x=>BigInt(s.epoch)<BigInt(x.floor.epoch)||(s.epoch===x.floor.epoch&&BigInt(s.nonce)<BigInt(x.floor.nonce))))return out('blocked','signer_floor_conflict');
    if(s.entered)return out('blocked','account_busy');
    if(lowerRelayUnresolved)return out('wait','relay_predecessor_unresolved');
    if(BigInt(s.relayNonce)<BigInt(p.relayNonce))return out('wait','relay_gap');
    if(['unknown','busy'].includes(pendingRelay))return out('blocked','relay_conflict');
    const advanced=BigInt(s.relayNonce)>BigInt(p.relayNonce);
    if(cancellation||advanced||o.inclusion.status==='included_reverted_local'){
      if(pendingRelay!=='clear_local')return out('blocked','relay_replacement_unsupported');
      return out('review_revocation',cancellation?'cancellation_intent': 'outer_transaction_unusable_wallet_authorization_current');
    }
    if(p.method==='transfer'&&p.signingSlots.some(slot=>i.signers.find(x=>x.slot===slot).transferDigest!==p.digest))return out('blocked','transfer_intent_mismatch');
    if(s.pending&&p.method==='transfer')return out('blocked','pending_control_freezes_transfer');
    const time=BigInt(now)>BigInt(o.head.timestamp)?BigInt(now):BigInt(o.head.timestamp);
    if(time<BigInt(p.validAfter))return out('wait','not_yet_valid');
    if(BigInt(p.validUntil)<time+30n)return out('wait','insufficient_retry_window');
    return out('review_exact_retry','same_envelope_only');
  }catch{return out('blocked','invalid_model_input');}
}
module.exports={decide};
