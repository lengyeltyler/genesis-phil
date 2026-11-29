// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;
import {PhilCustody, IPhilCollection, IMLDSA44} from "PhilCustody.sol";

/// One disposable test collectible per enrolled account, on Ethereum Sepolia.
contract SepoliaPhil is IPhilCollection {
    string public constant name = "Phil Recovery Test (Sepolia)";
    IMLDSA44 public immutable verifier;
    mapping(uint256 => address) public ownerOf;
    event Transfer(address indexed from,address indexed to,uint256 indexed tokenId);

    constructor(IMLDSA44 v) {
        require(block.chainid==11155111 && address(v).code.length!=0);
        verifier=v;
    }
    function predict(address d,address r) public view returns(address) {
        bytes32 code = keccak256(abi.encodePacked(type(PhilCustody).creationCode,abi.encode(this,verifier,d,r)));
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff),address(this),bytes32(0),code)))));
    }
    function enroll(address d,address r,bytes calldata dailySig,bytes calldata recoverySig) external {
        address account=predict(d,r);
        uint256 token=uint160(account);
        require(ownerOf[token]==address(0));
        bytes memory proof=abi.encodePacked(keccak256(abi.encode("Phil/Sprint4/Enroll",block.chainid,address(this),account,d,r)));
        require(verifier.verify(d,proof,dailySig) && verifier.verify(r,proof,recoverySig));
        require(address(new PhilCustody{salt:bytes32(0)}(this,verifier,d,r))==account);
        ownerOf[token]=account;
        emit Transfer(address(0),account,token);
    }
    function safeTransferFrom(address from,address to,uint256 token) external {
        // The demo receipt contract returns each test collectible to its original
        // account in the same transaction, including across relay disconnects.
        require(msg.sender==from && from==ownerOf[token] && to==address(this));
        ownerOf[token]=to; emit Transfer(from,to,token);
        address original=address(uint160(token));
        ownerOf[token]=original; emit Transfer(to,original,token);
    }
}
