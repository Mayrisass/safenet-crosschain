// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

import {IMessageProcessor} from "../interfaces/IMessageProcessor.sol";

/**
 * @title Test Message Processor
 * @notice Accepts local message from IMessageReceiver implemented contract.
 */
contract TestMessageProcessor is IMessageProcessor {
    address public immutable MESSAGE_RECEIVER_CONTRACT;

    mapping(uint256 chainId => mapping(address from => uint256 index)) public indexes;
    mapping(bytes32 indexHash => bytes32 hash) public hashes;

    event MessageProcessed(bytes32 hash);

    constructor(address messageReceiverContract_) {
        MESSAGE_RECEIVER_CONTRACT = messageReceiverContract_;
    }

    function calculateIndexHash(uint256 chainId, address from, uint256 index) public pure returns (bytes32) {
        return keccak256(abi.encode(chainId, from, index));
    }

    /**
     * @inheritdoc IMessageProcessor
     */
    function processMessageFromReceiver(uint256 chainId, address from, bytes calldata data) external {
        require(msg.sender == MESSAGE_RECEIVER_CONTRACT, UntrustedReceiver());
        uint256 index = ++indexes[chainId][from]; // Index starts from 1
        bytes32 indexHash = calculateIndexHash(chainId, from, index);
        bytes32 hash = abi.decode(data, (bytes32));
        hashes[indexHash] = hash;
        emit MessageProcessed(hash);
    }
}
