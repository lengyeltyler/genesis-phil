// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// RESEARCH ONLY. Unoptimized FIPS 205 SHA2-128s verification experiment.
/// No custody, ownership, upgrades, or asset execution. Not audited.
/// Implements pure mode for a 32-byte study message and variable context.
contract SLH128sStudy {
    function ad(uint8 layer, uint64 tree, uint8 typ, uint32 kp,
        uint32 height, uint32 index) private pure returns (bytes memory) {
        return abi.encodePacked(layer, tree, typ, kp, height, index);
    }
    function th(bytes16 seed, bytes memory addr_, bytes memory input)
        private pure returns (bytes16) {
        return bytes16(sha256(abi.encodePacked(seed, bytes32(0), bytes16(0), addr_, input)));
    }
    function read(bytes memory data, uint256 pos, uint256 len) private pure returns (uint256 v) {
        for(uint256 i; i<len; ++i) v=(v<<8)|uint8(data[pos+i]);
    }
    function part(bytes calldata sig, uint256 pos) private pure returns (bytes16) {
        return bytes16(sig[pos:pos+16]);
    }
    function verify(bytes32 pk, bytes32 message, bytes calldata sig, bytes calldata context)
        public pure returns (bool) {
        if(sig.length!=7856 || context.length>255) return false;
        bytes16 seed=bytes16(pk);
        bytes16 expected=bytes16(uint128(uint256(pk)));
        bytes16 r=part(sig,0);
        bytes32 inner=sha256(abi.encodePacked(r,seed,expected,bytes1(0),uint8(context.length),context,message));
        bytes memory digest=abi.encodePacked(sha256(abi.encodePacked(r,seed,inner,uint32(0))));
        uint64 tree=uint64(read(digest,21,7)&((uint256(1)<<54)-1));
        uint32 leaf=uint32(read(digest,28,2)&511);
        bytes memory roots=new bytes(14*16);
        uint256 pos=16;
        for(uint32 t; t<14; ++t) {
            // base_2^12 consumes 12 bits per FORS tree, MSB first.
            uint256 bit=t*12;
            uint32 idx=uint32((read(digest,bit/8,2)>>(4-(bit%8)))&4095);
            uint32 globalIndex=t*4096+idx;
            bytes16 node=th(seed,ad(0,tree,3,leaf,0,globalIndex),abi.encodePacked(part(sig,pos)));
            pos+=16;
            for(uint32 j; j<12; ++j) {
                bytes16 sibling=part(sig,pos); pos+=16;
                bytes memory children=(globalIndex&1)==0?abi.encodePacked(node,sibling):abi.encodePacked(sibling,node);
                globalIndex>>=1;
                node=th(seed,ad(0,tree,3,leaf,j+1,globalIndex),children);
            }
            for(uint256 b; b<16; ++b) roots[t*16+b]=node[b];
        }
        bytes16 current=th(seed,ad(0,tree,4,leaf,0,0),roots);
        for(uint8 layer; layer<7; ++layer) {
            uint8[35] memory digits;
            uint256 checksum;
            for(uint256 i; i<32; ++i) {
                digits[i]=uint8((uint128(current)>>(124-4*i))&15);
                checksum+=15-digits[i];
            }
            digits[32]=uint8(checksum>>8);
            digits[33]=uint8((checksum>>4)&15);
            digits[34]=uint8(checksum&15);
            bytes memory tops=new bytes(35*16);
            for(uint32 i; i<35; ++i) {
                bytes16 node=part(sig,pos); pos+=16;
                for(uint32 step=digits[i]; step<15; ++step)
                    node=th(seed,ad(layer,tree,0,leaf,i,step),abi.encodePacked(node));
                for(uint256 b; b<16; ++b) tops[i*16+b]=node[b];
            }
            current=th(seed,ad(layer,tree,1,leaf,0,0),tops);
            uint32 idx=leaf;
            for(uint32 j; j<9; ++j) {
                bytes16 sibling=part(sig,pos); pos+=16;
                bytes memory children=(idx&1)==0?abi.encodePacked(current,sibling):abi.encodePacked(sibling,current);
                idx>>=1;
                current=th(seed,ad(layer,tree,2,0,j+1,idx),children);
            }
            leaf=uint32(tree&511); tree>>=9;
        }
        return pos==7856 && current==expected;
    }
}

/// Measures repeated independent verifier calls only. NOT a wallet or quorum policy.
contract VerificationBatchStudy {
    SLH128sStudy public immutable verifier;
    constructor(SLH128sStudy v) { verifier=v; }
    function verifyBatch(bytes32[] calldata keys, bytes32 message, bytes[] calldata sigs,
        bytes calldata context) external view returns(bool) {
        require(keys.length==sigs.length && keys.length>0 && keys.length<=5);
        for(uint256 i; i<keys.length; ++i)
            if(!verifier.verify(keys[i],message,sigs[i],context)) return false;
        return true;
    }
}
