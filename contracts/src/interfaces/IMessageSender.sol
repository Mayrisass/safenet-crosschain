// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

/**
 * @title Message Sender Interface
 * @notice Send messages to a receiver on a specific chain or same chain.
 * @dev This allows the Safenet contracts to be implemented in a way that is agnostic to the underlying bridging
 *      mechanism used, or work without bridging at all (for example, when communicating between contracts on the same
 *      chain).
 *      Depending on the bridging mechanism, make sure to implement `receive(...)` if there are fees involved for messaging.
 */
interface IMessageSender {
    /**
     * @notice Event emitted when a local message is sent.
     * @param messageReceipt The receipt of the message.
     * @dev messageReceipt is kept for future proofing.
     */
    event LocalMessageSent(bytes messageReceipt);

    /**
     * @notice Event emitted when a cross-chain message is sent.
     * @param messageReceipt The receipt of the message.
     */
    event CrossChainMessageSent(bytes messageReceipt);

    /**
     * @notice Get the fee for sending a message.
     * Question: For future proofing, should it also return token address? address(0) for ETH?
     */
    function getMessageFee(uint256 chainId, address to, bytes calldata data) external view returns (uint256);

    /**
     * @notice Sends a message to the particular chain and to address.
     * @param chainId The ID of the chain where the receiver contract is available.
     * @param to The address of the receiver contract in that chain.
     * @param data The message data to send.
     * @dev Anyone can call this, so append `msg.sender` to the data part for verification in receiver.
     */
    function sendMessage(uint256 chainId, address to, bytes memory data) external payable;
}
