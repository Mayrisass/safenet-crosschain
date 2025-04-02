// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

/**
 * @title Message Receiver Interface
 * @notice A contract that can receive messages from an {IMessageSender}.
 */
interface IMessageReceiver {
    /**
     * @notice Error indicating that the sender is invalid.
     */
    error InvalidSender();

    /**
     * @notice Error indicating that the from address is invalid.
     */
    error InvalidFromAddress(address from);

    /**
     * @notice Check if the sender is trusted.
     */
    function isTrustedSender(uint256 chainId) external view returns (bool);

    /**
     * @notice Receive a message.
     * @param chainId The ID of the chain where the message originated from.
     * @param from The address that sent the message.
     * @param data The data to send with the message.
     * @dev Only message from trusted source should be received.
     */
    function receiveMessage(uint256 chainId, address from, bytes calldata data) external;
}
