// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

/**
 * @title Message Receiver Interface
 * @notice A contract that can receive messages from an {IMessageSender}.
 */
interface IMessageReceiver {
    /**
     * @notice Receive a message.
     * @param chainId The ID of the chain where the message originated from.
     * @param from The address that sent the message.
     * @param data The data to send with the message.
     */
    function receiveMessage(uint256 chainId, address from, bytes memory data) external;
}
