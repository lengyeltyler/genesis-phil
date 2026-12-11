// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import './TransferStudy.sol';
/// Local research only. Adds no new recovery authority or wallet-paid revocation fee.
contract TransferRevokeStudy is TransferStudy {
 bytes32 public constant REVOKE_DOMAIN=keccak256("Phil.PQ.SpendRevokeEnvelope.v1");
 bytes32 public constant REVOKE_PAYLOAD=keccak256("Phil.PQ.SpendRevokePayload.v1");
 struct Revoke {uint256 epoch;uint256 nonce;uint64 validAfter;uint64 validUntil;}
 event SpendRevoked(bytes32 indexed digest,uint256 indexed oldNonce,uint256 newNonce);
 constructor(address v,bytes32 vh,bytes32[3] memory k,address t,bytes32 th) TransferStudy(v,vh,k,t,th){}
 function revokeDigest(Revoke memory s) public view returns(bytes32){
  bytes32 payload=keccak256(abi.encode(REVOKE_PAYLOAD,s.nonce+1));
  return keccak256(abi.encode(REVOKE_DOMAIN,block.chainid,address(this),configuration(keys),s.epoch,uint8(2),s.nonce,s.validAfter,s.validUntil,uint8(2),payload));
 }
 function revokeSpend(Revoke calldata s,uint8[2] calldata slots,bytes[2] calldata sigs) external nonReentrant {
  require(s.epoch==epoch && s.nonce==spendNonce,"spend sequence");
  require(s.validAfter<=s.validUntil && block.timestamp>=s.validAfter && block.timestamp<=s.validUntil,"window");
  require(uint256(s.validUntil)-s.validAfter<=MAX_WINDOW,"window too wide");
  require(slots[0]<3 && slots[1]<3 && slots[0]!=slots[1],"quorum");
  require(address(verifier).codehash==codehash,"codehash");bytes32 d=revokeDigest(s);
  for(uint256 i;i<2;i++){
   bytes memory data=abi.encodeWithSelector(IV6Verifier.verify.selector,keys[slots[i]],d,sigs[i],bytes("Phil.PQ.SpendRevoke.v1"));
   address v=address(verifier);bool ok;uint256 n;uint256 answer;
   assembly ("memory-safe") {let p:=mload(0x40) mstore(p,0) ok:=staticcall(3000000,v,add(data,32),mload(data),p,32) n:=returndatasize() answer:=mload(p)}
   require(ok && n==32 && answer==1,"signature");
  }
  spendNonce++;emit SpendRevoked(d,s.nonce,spendNonce);
 }
}
