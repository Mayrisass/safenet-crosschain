// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

import {IMessageSender} from "../interfaces/IMessageSender.sol";
import {IMessageReceiver} from "../interfaces/IMessageReceiver.sol";
import {IMessageProcessor} from "../interfaces/IMessageProcessor.sol";

contract TestMessageReceiver is IMessageReceiver {
    address messageSender;

    event MessageProcessed(address to, uint256 chainId, address from, bytes hash);

    constructor(address messageSender_) {
        messageSender = messageSender_;
    }

    /**
     * @inheritdoc IMessageReceiver
     */
    function isTrustedSender(uint256 chainId) public view returns (bool) {
        return messageSender == msg.sender;
    }

    /**
     * @inheritdoc IMessageReceiver
     */
    function receiveMessage(uint256 chainId, address from, bytes memory data) external {
        require(isTrustedSender(chainId), InvalidSender());
        (bytes memory toAndHash, address from) = abi.decode(data, (bytes, address));
        (address to, bytes memory hash) = abi.decode(toAndHash, (address, bytes));

        IMessageProcessor(to).processMessageFromReceiver(chainId, from, hash);
        emit MessageProcessed(to, chainId, from, hash);
    }
}
