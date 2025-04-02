// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

/**
 * @title Receiver Interface
 * @notice A contract that can receive messages from an {IMessageReceiver}.
 */
interface IMessageProcessor {
    /**
     * @notice Attempt to send a message from an untrusted receiver contract.
     */
    error UntrustedReceiver();

    /**
     * @notice Receive a message from {IMessageReceiver}.
     * @param chainId The ID of the chain where the message was sent from.
     * @param from The address of the actual sender.
     * @param data The data to send with the message.
     * @dev Should only be called by a trusted receiver.
     */
    function processMessageFromReceiver(uint256 chainId, address from, bytes calldata data) external;
}
