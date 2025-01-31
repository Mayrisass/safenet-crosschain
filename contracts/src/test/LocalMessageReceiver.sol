// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

import {IMessageReceiver} from "../interfaces/IMessageReceiver.sol";
import {IMessageProcessor} from "../interfaces/IMessageProcessor.sol";

/**
 * @title Local Message Receiver
 * @notice Send messages to a contract on the same chain.
 */
contract LocalMessageReceiver is IMessageReceiver {
    address public immutable MESSAGE_SENDER;

    constructor(address messageSender_) {
        MESSAGE_SENDER = messageSender_;
    }

    /**
     * @inheritdoc IMessageReceiver
     */
    function isTrustedSender(uint256 /* chainId */) public view returns (bool) {
        return MESSAGE_SENDER == msg.sender;
    }

    /**
     * @inheritdoc IMessageReceiver
     */
    function receiveMessage(uint256 chainId, address /* from */, bytes memory data) external {
        require(isTrustedSender(chainId), InvalidSender());
        (bytes memory messageProcessorAndHash, address messageSender) = abi.decode(data, (bytes, address));
        (address messageProcessor, bytes memory hash) = abi.decode(messageProcessorAndHash, (address, bytes));

        IMessageProcessor(messageProcessor).processMessageFromReceiver(chainId, messageSender, hash);
    }
}
