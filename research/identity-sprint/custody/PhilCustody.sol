// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

interface IPhilCollection {
    function safeTransferFrom(address from, address to, uint256 token) external;
}
interface IMLDSA44 {
    function verify(address key, bytes calldata message, bytes calldata signature) external view returns (bool);
}

/// @notice Research-only account for the Genesis NFT. The offline key is a
/// full replacement authority. Public relayers pay gas but gain no authority.
contract PhilCustody {
    enum Action { Transfer, Rotate, Recover, Login, RecoverPair, RecoveryCheck }
    bytes32 private constant DOMAIN = keccak256("Phil.Genesis.Custody.Research.v2");
    IPhilCollection public immutable collection;
    IMLDSA44 public immutable verifier;
    address public recoveryKey;
    address public dailyKey;
    uint256 public epoch = 1;
    uint256 public nonce;
    mapping(bytes32 => bool) public enrolled;
    event DailyKeyChanged(uint256 indexed epoch, address indexed next, Action action);
    event PairRecovered(uint256 indexed epoch, address indexed daily, address indexed recovery);
    error InvalidKey();
    error Unauthorized();
    error Expired();
    error InvalidDestination();

    constructor(IPhilCollection nft, IMLDSA44 mldsa, address daily, address recovery) {
        require(address(nft).code.length != 0 && address(mldsa).code.length != 0);
        collection = nft;
        verifier = mldsa;
        _enroll(daily);
        _enroll(recovery);
        dailyKey = daily;
        recoveryKey = recovery;
    }

    function _enroll(address key) private {
        // The local signer prepares and checks the entire blob before approval.
        // On-chain length/uniqueness checks alone do not validate preprocessing.
        if (key.code.length != 20545 || enrolled[key.codehash]) revert InvalidKey();
        enrolled[key.codehash] = true;
    }

    function actionDigest(Action action, bytes32 payload, uint256 deadline) public view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN, block.chainid, address(this), address(collection),
            epoch, nonce, action, payload, deadline));
    }

    function _verify(address key, bytes32 digest, bytes calldata signature) private view returns (bool) {
        return verifier.verify(key, abi.encodePacked(digest), signature);
    }

    function transfer(uint256 token, address destination, uint256 deadline, bytes calldata signature) external {
        if (block.timestamp > deadline) revert Expired();
        if (destination == address(0) || destination == address(this)) revert InvalidDestination();
        bytes32 digest = actionDigest(Action.Transfer, keccak256(abi.encode(token, destination)), deadline);
        if (!_verify(dailyKey, digest, signature)) revert Unauthorized();
        ++nonce;
        collection.safeTransferFrom(address(this), destination, token);
    }

    function replaceDaily(bool recovering, address next, uint256 deadline, bytes calldata approval,
        bytes calldata acceptance) external {
        if (block.timestamp > deadline) revert Expired();
        Action action = recovering ? Action.Recover : Action.Rotate;
        bytes32 digest = actionDigest(action, keccak256(abi.encode(next, next.codehash)), deadline);
        _enroll(next); // Reverts atomically on either signature failure.
        if (!_verify(recovering ? recoveryKey : dailyKey, digest, approval) ||
            !_verify(next, digest, acceptance)) revert Unauthorized();
        dailyKey = next;
        ++epoch;
        ++nonce;
        emit DailyKeyChanged(epoch, next, action);
    }

    function recoverPair(address nextDaily, address nextRecovery, uint256 deadline, bytes calldata approval,
        bytes calldata dailyAcceptance, bytes calldata recoveryAcceptance) external {
        if (block.timestamp > deadline) revert Expired();
        bytes32 payload = keccak256(abi.encode(nextDaily, nextDaily.codehash, nextRecovery, nextRecovery.codehash));
        bytes32 digest = actionDigest(Action.RecoverPair, payload, deadline);
        if (!_verify(recoveryKey, digest, approval)) revert Unauthorized();
        _enroll(nextDaily);
        _enroll(nextRecovery);
        if (!_verify(nextDaily, digest, dailyAcceptance) ||
            !_verify(nextRecovery, digest, recoveryAcceptance)) revert Unauthorized();
        dailyKey = nextDaily;
        recoveryKey = nextRecovery;
        ++epoch;
        ++nonce;
        emit PairRecovered(epoch, nextDaily, nextRecovery);
    }

    function recoveryDigest(bytes32 challenge) public view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN, block.chainid, address(this), epoch, Action.RecoveryCheck, challenge));
    }

    function validRecovery(bytes32 challenge, bytes calldata signature) external view returns (bool) {
        return _verify(recoveryKey, recoveryDigest(challenge), signature);
    }

    // Login challenges are scoped separately from spending and survive an
    // unrelated transfer. The relying party consumes its own random nonce.
    function loginDigest(bytes32 challenge) public view returns (bytes32) {
        return keccak256(abi.encode(DOMAIN, block.chainid, address(this), epoch, Action.Login, challenge));
    }

    function validLogin(bytes32 challenge, bytes calldata signature) external view returns (bool) {
        return _verify(dailyKey, loginDigest(challenge), signature);
    }

    function onERC721Received(address, address, uint256, bytes calldata) external view returns (bytes4) {
        require(msg.sender == address(collection));
        return this.onERC721Received.selector;
    }
}
