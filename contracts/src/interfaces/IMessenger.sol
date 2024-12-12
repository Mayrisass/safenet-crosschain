// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

/**
 * @title Messenger Interface
 * @notice A contract that can send (for example by bridging) a message to a contract on the home chain.
 * @dev This allows the entry point to be implemented in a way that is agnostic to the underlying bridging mechanism
 *      used, or work without bridging at all (for example, for the entry point on the home chain).
 */
interface IMessenger {
    /**
     * @notice Sends a message to the home chain.
     * @param to The address to send the message to.
     * @param data The data to send with the message.
     */
    function sendMessage(address to, bytes memory data) external;
}
