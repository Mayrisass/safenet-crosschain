// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

import {IMessageSender} from "../interfaces/IMessageSender.sol";
import {IMessageReceiver} from "../interfaces/IMessageReceiver.sol";
import {IMessageProcessor} from "../interfaces/IMessageProcessor.sol";

contract TestMessageReceiver is IMessageReceiver {
    address public immutable MESSAGE_SENDER;

    event MessageProcessed(address to, uint256 chainId, address from, bytes hash);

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
        emit MessageProcessed(messageProcessor, chainId, messageSender, hash);
    }
}
