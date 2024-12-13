// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

/**
 * @title Message Sender Interface
 * @notice Send messages to a receiver on a specific chain.
 * @dev This allows the Safenet contracts to be implemented in a way that is agnostic to the underlying bridging
 *      mechanism used, or work without bridging at all (for example, when communicating between contracts on the same
 *      chain).
 */
interface IMessageSender {
    /**
     * @notice The destination chain for the message.
     * @return chainId The ID of the destination chain.
     */
    function destinationChain() external view returns (uint256 chainId);

    /**
     * @notice Sends a message to the destination chain.
     * @param to The address of the contract to message.
     * @param data The message data to send.
     */
    function send(address to, bytes memory data) external;
}
