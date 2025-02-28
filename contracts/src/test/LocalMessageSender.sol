// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

import {IMessageSender} from "../interfaces/IMessageSender.sol";
import {IMessageReceiver} from "../interfaces/IMessageReceiver.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title Local Message Sender
 * @notice Send messages to a contract on the same chain.
 */
contract LocalMessageSender is IMessageSender, Ownable {
    uint256 public messageFee;

    /**
     * @notice Error indicating that the message fee is insufficient.
     * @param required The fee required.
     * @param sent The fee sent.
     */
    error InsufficientMessageFee(uint256 required, uint256 sent);

    /**
     * @param _messageFee The message fee.
     * @param _owner The owner of the contract.
     */
    constructor(address _owner, uint256 _messageFee) Ownable(_owner) {
        messageFee = _messageFee;
    }

    /**
     * @notice Set the message fee.
     * @param _messageFee The new message fee.
     */
    function setMessageFee(uint256 _messageFee) external onlyOwner {
        messageFee = _messageFee;
    }

    /**
     * @inheritdoc IMessageSender
     */
    function getMessageFee(uint256, address, bytes memory) external view returns (uint256) {
        return messageFee;
    }

    /**
     * @inheritdoc IMessageSender
     */
    function sendMessage(uint256 chainId, address to, bytes memory data) external payable override {
        require(msg.value >= messageFee, InsufficientMessageFee(messageFee, msg.value));
        IMessageReceiver(to).receiveMessage(chainId, to, abi.encode(data, msg.sender));
    }
}
