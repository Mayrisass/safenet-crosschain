// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

import {IMessageSender} from "../../interfaces/IMessageSender.sol";
import {IMessageReceiver} from "../../interfaces/IMessageReceiver.sol";

/**
 * @title Local Message Sender
 * @notice Send messages to a contract on the same chain.
 */
contract LocalMessageSender is IMessageSender {
    /**
     * @inheritdoc IMessageSender
     */
    function destinationChain() external view override returns (uint256 chainId) {
        return block.chainid;
    }

    /**
     * @inheritdoc IMessageSender
     */
    function send(address to, bytes memory data) external override {
        IMessageReceiver(to).receiveMessage(block.chainid, msg.sender, data);
    }
}
