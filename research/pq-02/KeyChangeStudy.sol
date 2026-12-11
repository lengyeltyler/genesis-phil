// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;
interface IStudyVerifier { function verify(bytes32,bytes32,bytes calldata,bytes calldata) external view returns(bool); }
/// RESEARCH ONLY: no assets, withdrawal, fees, or algorithm upgrades. Not audited.
contract KeyChangeStudy {
    IStudyVerifier public immutable verifier;
    bytes32 public immutable verifierCodehash;
    bytes32[3] public keys;
    uint256 public epoch;
    uint256 public controlNonce;
    bytes32 public pending;
    uint256 public readyAt;
    uint256 public constant DELAY=48 hours;
    constructor(address v,bytes32[3] memory initial) {
        distinct(initial); verifier=IStudyVerifier(v); verifierCodehash=v.codehash; keys=initial;
    }
    function distinct(bytes32[3] memory k) private pure {
        require(k[0]!=0 && k[1]!=0 && k[2]!=0 && k[0]!=k[1] && k[0]!=k[2] && k[1]!=k[2],"keys");
    }
    function digest(uint8 action,bytes32 config,uint256 slot) public view returns(bytes32) {
        return keccak256(abi.encode("Phil.PQ02.KeyChangeStudy.v1",block.chainid,address(this),
            address(verifier),verifierCodehash,epoch,controlNonce,action,config,slot));
    }
    function valid(bytes32 pk,bytes32 message,bytes calldata sig) private view {
        require(address(verifier).codehash==verifierCodehash,"codehash");
        require(verifier.verify(pk,message,sig,bytes("Phil.PQ02.Control")),"signature");
    }
    function quorum(bytes32 msg_,uint8[2] calldata slots,bytes[2] calldata sigs) private view {
        require(slots[0]<3 && slots[1]<3 && slots[0]!=slots[1],"quorum");
        for(uint256 i;i<2;i++) valid(keys[slots[i]],msg_,sigs[i]);
    }
    function propose(bytes32[3] calldata next,uint8[2] calldata slots,bytes[2] calldata approvals,bytes[3] calldata proofs) external {
        distinct(next); bytes32 config=keccak256(abi.encode(next));
        quorum(digest(1,config,0),slots,approvals);
        for(uint256 i;i<3;i++) valid(next[i],digest(2,config,i),proofs[i]);
        pending=config; readyAt=block.timestamp+DELAY; controlNonce++;
    }
    function cancel(uint8[2] calldata slots,bytes[2] calldata approvals) external {
        require(pending!=0,"pending"); quorum(digest(3,pending,0),slots,approvals);
        delete pending; delete readyAt; controlNonce++;
    }
    function finalize(bytes32[3] calldata next) external {
        require(pending!=0 && block.timestamp>=readyAt,"delay");
        require(keccak256(abi.encode(next))==pending,"configuration");
        keys=next; epoch++; delete pending; delete readyAt;
    }
    // Models the freeze gate only; deliberately has no spending functionality.
    function transfersFrozen() external view returns(bool) {return pending!=0;}
}
