// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
import './ControlV6Study.sol';
/// Local lab account only. Unreviewed and not approved for deposits.
contract TransferStudy is ControlV6Study {
 bytes32 public constant SPEND_DOMAIN=keccak256("Phil.PQ.TransferEnvelope.v1");
 bytes32 public constant PAYLOAD_DOMAIN=keccak256("Phil.PQ.TransferPayload.v1");
 address public immutable supportedToken; bytes32 public immutable tokenCodehash;
 uint256 public spendNonce;
 uint256 public constant INNER_RESERVE=60000;
 uint256 public constant OUTER_RESERVE=60000;
 struct Spend {uint256 epoch;uint256 nonce;uint64 validAfter;uint64 validUntil;address asset;address recipient;uint256 amount;address feeRecipient;uint256 fee;uint32 assetGas;uint32 feeGas;}
 event TransferResult(bytes32 indexed digest,uint256 indexed nonce,bool success);
 constructor(address v,bytes32 vh,bytes32[3] memory k,address token,bytes32 th) ControlV6Study(v,vh,k){
  require(token.code.length>0 && token.codehash==th,"token profile");supportedToken=token;tokenCodehash=th;
 }
 receive() external payable {}
 function transferDigest(Spend memory s) public view returns(bytes32){
  bytes32 payload=keccak256(abi.encode(PAYLOAD_DOMAIN,s.asset,s.asset==address(0)?bytes32(0):tokenCodehash,s.recipient,s.amount,s.feeRecipient,s.fee,s.assetGas,s.feeGas));
  return keccak256(abi.encode(SPEND_DOMAIN,block.chainid,address(this),configuration(keys),s.epoch,uint8(2),s.nonce,s.validAfter,s.validUntil,uint8(1),payload));
 }
 function transfer(Spend calldata s,uint8[2] calldata slots,bytes[2] calldata sigs) external nonReentrant returns(bool success){
  require(pendingId==0,"frozen");require(s.epoch==epoch && s.nonce==spendNonce,"spend sequence");
  require(s.validAfter<=s.validUntil && block.timestamp>=s.validAfter && block.timestamp<=s.validUntil,"window");
  require(uint256(s.validUntil)-s.validAfter<=MAX_WINDOW,"window too wide");
  require(s.asset==address(0) || (s.asset==supportedToken && s.asset.codehash==tokenCodehash),"asset");
  require(s.recipient!=address(0) && s.recipient!=address(this) && s.amount>0,"recipient/amount");
  require(s.assetGas>=10000 && s.assetGas<=500000 && s.feeGas>=10000 && s.feeGas<=100000,"gas bounds");
  require(s.fee==0?s.feeRecipient==address(0):(s.feeRecipient!=address(0) && s.feeRecipient!=address(this)),"fee recipient");
  require(slots[0]<3 && slots[1]<3 && slots[0]!=slots[1],"quorum");
  require(address(verifier).codehash==codehash,"codehash");bytes32 d=transferDigest(s);
  for(uint256 i;i<2;i++){
   bytes memory data=abi.encodeWithSelector(IV6Verifier.verify.selector,keys[slots[i]],d,sigs[i],bytes("Phil.PQ.Transfer.v1"));
   address v=address(verifier);bool ok;uint256 n;uint256 answer;
   assembly ("memory-safe") {let p:=mload(0x40) mstore(p,0) ok:=staticcall(3000000,v,add(data,32),mload(data),p,32) n:=returndatasize() answer:=mload(p)}
   require(ok && n==32 && answer==1,"signature");
  }
  bytes memory inner=abi.encodeCall(this.executeAsset,(s.asset,s.recipient,s.amount,s.assetGas));
  uint256 innerGas=uint256(s.assetGas)+INNER_RESERVE;
  // Reserve for the inner call's EIP-150 reduction, fee call and outer bookkeeping.
  require(gasleft()>=innerGas+(innerGas+62)/63+uint256(s.feeGas)*2+OUTER_RESERVE,"insufficient execution gas");
  spendNonce++;
  address self=address(this);
  assembly ("memory-safe") {success:=call(innerGas,self,0,add(inner,32),mload(inner),0,0)}
  if(success && s.fee>0){
   address beneficiary=s.feeRecipient;uint256 value=s.fee;uint256 feeGas=s.feeGas;bool paid;
   assembly ("memory-safe") {paid:=call(feeGas,beneficiary,value,0,0,0,0)}
   require(paid,"fee failed"); // Rolls back asset effects AND nonce if payment fails.
  }
  emit TransferResult(d,s.nonce,success);
 }
 // Self-call transaction boundary rolls back even a token that writes then returns false.
 function executeAsset(address asset,address recipient,uint256 amount,uint32 budget) external {
  require(msg.sender==address(this),"self only");
  // Conservative call overhead allowance, including ETH value/new-account costs.
  require(gasleft()>=uint256(budget)+(uint256(budget)+62)/63+40000,"inner gas");
  bool ok;
  if(asset==address(0)){
   assembly ("memory-safe") {ok:=call(budget,recipient,amount,0,0,0,0)}
   require(ok,"ETH failed");
  }else{
   bytes memory data=abi.encodeWithSelector(bytes4(0xa9059cbb),recipient,amount);uint256 n;uint256 answer;
   assembly ("memory-safe") {let p:=mload(0x40) mstore(p,0) ok:=call(budget,asset,0,add(data,32),mload(data),p,32) n:=returndatasize() answer:=mload(p)}
   require(ok && n==32 && answer==1,"token failed");
  }
 }
}
