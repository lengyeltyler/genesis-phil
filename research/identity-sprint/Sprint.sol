// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

// Disposable receiver for simulated NFTs only. No asset withdrawal or recovery.
contract SprintReceiver {
    address public immutable collection;
    bytes32 public immutable initialKey;
    constructor(address nft, bytes32 key) {
        require(nft.code.length > 0 && key != 0);
        collection = nft;
        initialKey = key;
    }
    function onERC721Received(address, address, uint256, bytes calldata) external view returns (bytes4) {
        require(msg.sender == collection);
        return this.onERC721Received.selector;
    }
}

interface Receiver {
    function onERC721Received(address, address, uint256, bytes calldata) external returns (bytes4);
}
contract FixtureNFT {
    mapping(uint256 => address) public ownerOf;
    uint256 public totalMinted;
    function mintPhil(uint256) external returns (uint256 id) {
        id = totalMinted++;
        ownerOf[id] = msg.sender;
        require(Receiver(msg.sender).onERC721Received(msg.sender, address(0), id, "") == Receiver.onERC721Received.selector);
    }
    function safeTransferFrom(address from, address to, uint256 id) external {
        require(msg.sender == from && ownerOf[id] == from);
        ownerOf[id] = to;
        require(Receiver(to).onERC721Received(msg.sender, from, id, "") == Receiver.onERC721Received.selector);
    }
    function tokenURI(uint256) external pure returns (string memory) { return "fixture:phil"; }
}
struct Op {
    address sender; uint256 nonce; bytes initCode; bytes callData; bytes32 accountGasLimits;
    uint256 preVerificationGas; bytes32 gasFees; bytes paymasterAndData; bytes signature;
}
interface Account {
    function validateUserOp(Op calldata, bytes32, uint256) external returns (uint256);
}
// Exercises the released V1 signer and execution path. Archive mode uses EntryPoint v0.7 itself.
contract FixtureEntryPoint {
    mapping(address => uint256) public balanceOf;
    mapping(address => uint256) private nonce;
    function depositTo(address a) external payable { balanceOf[a] += msg.value; }
    function getNonce(address a, uint192 lane) external view returns (uint256) { require(lane == 0); return nonce[a]; }
    function getUserOpHash(Op calldata op) public view returns (bytes32) {
        return keccak256(abi.encode(address(this), block.chainid, op.sender, op.nonce, op.callData,
            op.accountGasLimits, op.preVerificationGas, op.gasFees));
    }
    function handleOps(Op[] calldata ops, address payable) external {
        for (uint256 i; i < ops.length; i++) {
            Op calldata op = ops[i];
            require(op.nonce == nonce[op.sender]++);
            uint256 result = Account(op.sender).validateUserOp(op, getUserOpHash(op), 0);
            require(uint160(result) == 0 && block.timestamp <= uint48(result >> 160) && block.timestamp >= uint48(result >> 208));
            (bool ok,) = op.sender.call(op.callData);
            require(ok);
        }
    }
}
