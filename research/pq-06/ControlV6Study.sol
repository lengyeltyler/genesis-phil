// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
interface IV6Verifier {function verify(bytes32,bytes32,bytes calldata,bytes calldata) external view returns(bool);}
/// Research state machine only: no assets or transfers. Not audited.
contract ControlV6Study {
 bytes32 public constant DOMAIN=keccak256("Phil.PQ.ControlEnvelope.v2");
 bytes32 public constant PROFILE_DOMAIN=keccak256("Phil.PQ.VerifierProfile.v1");
 bytes32 public constant ALGORITHM=keccak256("FIPS205.SLH-DSA-SHA2-128s.pure");
 bytes32 public constant CONFIG_DOMAIN=keccak256("Phil.PQ.Configuration.v1");
 bytes32 public constant CHANGE_DOMAIN=keccak256("Phil.PQ.ChangePayload.v1");
 bytes32 public constant CANCEL_DOMAIN=keccak256("Phil.PQ.CancelPayload.v1");
 bytes32 public constant POP_DOMAIN=keccak256("Phil.PQ.Possession.v2");
 bytes32 public constant INVALIDATE_DOMAIN=keccak256("Phil.PQ.InvalidatePayload.v2");
 uint64 public constant DELAY=172800;
 uint64 public constant MAX_WINDOW=3600;
 IV6Verifier public immutable verifier; bytes32 public immutable codehash; bytes32 public immutable profile;
 bytes32[3] public keys; mapping(bytes32=>bool) public retired;
 uint256 public epoch; uint256 public controlNonce;
 bytes32 public pendingId; bytes32 public pendingConfig; uint256 public readyAt;
 uint256 private entered;
 modifier nonReentrant(){require(entered==0,"reentrant");entered=1;_;entered=0;}
 struct Header {uint256 epoch; uint256 nonce; uint64 validAfter; uint64 validUntil; bytes32 previous;}
 constructor(address v,bytes32 expectedCodehash,bytes32[3] memory initial){
  require(v.code.length>0,"verifier absent");
  require(v.codehash==expectedCodehash,"verifier hash");
  distinct(initial);verifier=IV6Verifier(v);codehash=v.codehash;
  profile=keccak256(abi.encode(PROFILE_DOMAIN,ALGORITHM,v,v.codehash));keys=initial;
 }
 function distinct(bytes32[3] memory k) private pure {require(k[0]!=0 && k[1]!=0 && k[2]!=0 && k[0]!=k[1] && k[0]!=k[2] && k[1]!=k[2],"keys");}
 function configuration(bytes32[3] memory k) public view returns(bytes32){return keccak256(abi.encode(CONFIG_DOMAIN,profile,k));}
 function envelope(uint8 action,Header memory h,bytes32 payload) public view returns(bytes32){
  return keccak256(abi.encode(DOMAIN,block.chainid,address(this),configuration(keys),h.epoch,uint8(1),h.nonce,h.validAfter,h.validUntil,action,payload));
 }
 function changeDigest(Header memory h,bytes32[3] memory next) public view returns(bytes32){
  return envelope(h.previous==0?1:2,h,keccak256(abi.encode(CHANGE_DOMAIN,configuration(next),h.previous,DELAY,h.epoch+1)));
 }
 function cancelDigest(Header memory h) public view returns(bytes32){return envelope(3,h,keccak256(abi.encode(CANCEL_DOMAIN,h.previous)));}
 function invalidateDigest(Header memory h) public view returns(bytes32){
  return envelope(4,h,keccak256(abi.encode(INVALIDATE_DOMAIN,h.previous,h.nonce+1)));
 }
 function possession(bytes32 proposal,uint8 slot) public pure returns(bytes32){return keccak256(abi.encode(POP_DOMAIN,proposal,slot));}
 function header(Header memory h) private view {
  require(h.epoch==epoch && h.nonce==controlNonce,"sequence");
  require(h.validAfter<=h.validUntil && block.timestamp>=h.validAfter && block.timestamp<=h.validUntil,"window");
  require(uint256(h.validUntil)-uint256(h.validAfter)<=MAX_WINDOW,"window too wide");
  require(h.previous==pendingId,"pending");
 }
 function valid(bytes32 pk,bytes32 digest,bytes calldata sig,bytes memory ctx) private view {
  require(address(verifier).codehash==codehash,"codehash");require(verifier.verify(pk,digest,sig,ctx),"signature");
 }
 function quorum(bytes32 digest,uint8[2] calldata slots,bytes[2] calldata sigs) private view {
  require(slots[0]<3 && slots[1]<3 && slots[0]!=slots[1],"quorum");
  for(uint256 i;i<2;i++)valid(keys[slots[i]],digest,sigs[i],bytes("Phil.PQ.Control.v2"));
 }
 function propose(Header calldata h,bytes32[3] calldata next,uint8[2] calldata slots,bytes[2] calldata sigs,bytes[3] calldata proofs) external nonReentrant {
  header(h);distinct(next);for(uint256 i;i<3;i++)require(!retired[next[i]],"retired");
  bytes32 d=changeDigest(h,next);quorum(d,slots,sigs);
  for(uint8 i;i<3;i++)valid(next[i],possession(d,i),proofs[i],bytes("Phil.PQ.Possession.v2"));
  pendingId=d;pendingConfig=configuration(next);readyAt=block.timestamp+DELAY;controlNonce++;
 }
 function cancel(Header calldata h,uint8[2] calldata slots,bytes[2] calldata sigs) external nonReentrant {
  header(h);require(pendingId!=0,"empty");quorum(cancelDigest(h),slots,sigs);clear();controlNonce++;
 }
 // Revokes unsubmitted control bundles without creating, clearing, or extending a freeze.
 function invalidateNonce(Header calldata h,uint8[2] calldata slots,bytes[2] calldata sigs) external nonReentrant {
  header(h);quorum(invalidateDigest(h),slots,sigs);controlNonce++;
 }
 function finalize(bytes32 id,bytes32[3] calldata next) external nonReentrant {
  require(pendingId!=0 && id==pendingId,"pending");require(block.timestamp>=readyAt,"delay");
  require(configuration(next)==pendingConfig,"configuration");require(address(verifier).codehash==codehash,"codehash");
  for(uint256 i;i<3;i++)if(keys[i]!=next[0] && keys[i]!=next[1] && keys[i]!=next[2])retired[keys[i]]=true;
  keys=next;epoch++;clear();
 }
 function clear() private {delete pendingId;delete pendingConfig;delete readyAt;}
 function transfersFrozen() external view returns(bool){return pendingId!=0;}
}
/// Deliberately forgeable test double. Never deploy as a real authorization verifier.
contract MockV6Verifier {
 function verify(bytes32 pk,bytes32 message,bytes calldata sig,bytes calldata ctx) external pure returns(bool){
  return sig.length==32 && bytes32(sig)==keccak256(abi.encode(pk,message,keccak256(ctx)));
 }
}
