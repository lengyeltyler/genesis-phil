// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// RESEARCH ONLY. Scratch-memory FIPS 205 SHA2-128s verification experiment.
/// No custody, ownership, upgrades, or asset execution. Not audited.
/// Implements pure mode for a 32-byte study message and variable context.
contract SLH128sV5Study {
    // Store one aligned 16-byte element without a per-byte Solidity copy loop.
    // Internal callers supply a valid index in a bytes array allocated below.
    function put16(bytes memory target, uint256 index, bytes16 value) private pure {
        assembly ("memory-safe") {
            let p := add(add(target,32),and(index,not(31)))
            let mask := 0xffffffffffffffffffffffffffffffff00000000000000000000000000000000
            switch and(index,16)
            case 0 { mstore(p,or(and(value,mask),and(mload(p),not(mask)))) }
            default { mstore(p,or(and(mload(p),mask),shr(128,value))) }
        }
    }
    // Compressed FIPS ADRS in 22 bytes, kept in the low 176 bits.
    function ad(uint8 layer, uint64 tree, uint8 typ, uint32 kp,
        uint32 height, uint32 index) private pure returns (uint176) {
        return (uint176(layer)<<168)|(uint176(tree)<<104)|(uint176(typ)<<96)
            |(uint176(kp)<<64)|(uint176(height)<<32)|uint176(index);
    }
    // Temporary memory above the free pointer is reused, not allocated per hash.
    // Payload words are left-aligned bytes16. SHA-256 output is truncated to 16 bytes.
    function th16(bytes16 seed, uint176 addr_, bytes16 value) private view returns (bytes16 out) {
        assembly ("memory-safe") {
            let p := mload(0x40)
            mstore(p, and(seed, 0xffffffffffffffffffffffffffffffff00000000000000000000000000000000))
            mstore(add(p,32),0)
            mstore(add(p,64),shl(80,addr_))
            mstore(add(p,86),value)
            if iszero(staticcall(gas(),2,p,102,p,32)) { revert(0,0) }
            out := and(mload(p), 0xffffffffffffffffffffffffffffffff00000000000000000000000000000000)
        }
    }
    function th32(bytes16 seed, uint176 addr_, bytes16 left, bytes16 right) private view returns (bytes16 out) {
        assembly ("memory-safe") {
            let p := mload(0x40)
            mstore(p, and(seed, 0xffffffffffffffffffffffffffffffff00000000000000000000000000000000))
            mstore(add(p,32),0)
            mstore(add(p,64),shl(80,addr_))
            mstore(add(p,86),left)
            mstore(add(p,102),right)
            if iszero(staticcall(gas(),2,p,118,p,32)) { revert(0,0) }
            out := and(mload(p), 0xffffffffffffffffffffffffffffffff00000000000000000000000000000000)
        }
    }
    function thN(bytes16 seed, uint176 addr_, bytes memory values) private view returns (bytes16 out) {
        assembly ("memory-safe") {
            let p := mload(0x40)
            mstore(p, and(seed, 0xffffffffffffffffffffffffffffffff00000000000000000000000000000000))
            mstore(add(p,32),0)
            mstore(add(p,64),shl(80,addr_))
            mcopy(add(p,86),add(values,32),mload(values))
            if iszero(staticcall(gas(),2,p,add(86,mload(values)),p,32)) { revert(0,0) }
            out := and(mload(p), 0xffffffffffffffffffffffffffffffff00000000000000000000000000000000)
        }
    }
    function read(bytes memory data, uint256 pos, uint256 len) private pure returns (uint256 v) {
        for(uint256 i; i<len; ++i) v=(v<<8)|uint8(data[pos+i]);
    }
    function part(bytes calldata sig, uint256 pos) private pure returns (bytes16) {
        return bytes16(sig[pos:pos+16]);
    }
    function verify(bytes32 pk, bytes32 message, bytes calldata sig, bytes calldata context)
        public view returns (bool) {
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
            bytes16 node=th16(seed,ad(0,tree,3,leaf,0,globalIndex),part(sig,pos));
            pos+=16;
            for(uint32 j; j<12; ++j) {
                bytes16 sibling=part(sig,pos); pos+=16;
                bool even=(globalIndex&1)==0;
                globalIndex>>=1;
                node=th32(seed,ad(0,tree,3,leaf,j+1,globalIndex),even?node:sibling,even?sibling:node);
            }
            put16(roots,t*16,node);
        }
        bytes16 current=thN(seed,ad(0,tree,4,leaf,0,0),roots);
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
                    node=th16(seed,ad(layer,tree,0,leaf,i,step),node);
                put16(tops,i*16,node);
            }
            current=thN(seed,ad(layer,tree,1,leaf,0,0),tops);
            uint32 idx=leaf;
            for(uint32 j; j<9; ++j) {
                bytes16 sibling=part(sig,pos); pos+=16;
                bool even=(idx&1)==0;
                idx>>=1;
                current=th32(seed,ad(layer,tree,2,0,j+1,idx),even?current:sibling,even?sibling:current);
            }
            leaf=uint32(tree&511); tree>>=9;
        }
        return pos==7856 && current==expected;
    }
}
