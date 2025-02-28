// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

import {IRouterClient} from "@chainlink/contracts-ccip/src/v0.8/ccip/interfaces/IRouterClient.sol";
import {Client} from "@chainlink/contracts-ccip/src/v0.8/ccip/libraries/Client.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {CCIPMessageReceiver} from "../message/receivers/CCIPMessageReceiver.sol";

contract TestCCIPRouter is IRouterClient, Ownable {
    uint256 public messageFee;
    mapping(uint64 chainSelector => uint256 chainId) public chainIds;

    constructor(address _owner, uint256 _fee) Ownable(_owner) {
        messageFee = _fee;
    }

    function setMessageFee(uint256 fee) external onlyOwner {
        messageFee = fee;
    }

    function isChainSupported(uint64) external view returns (bool supported) {
        return true;
    }

    function getFee(
        uint64 /* destinationChainSelector */,
        Client.EVM2AnyMessage memory /* message */
    ) external view returns (uint256 fee) {
        return messageFee;
    }

    function ccipSend(
        uint64 destinationChainSelector,
        Client.EVM2AnyMessage calldata message
    ) external payable returns (bytes32 messageId) {
        require(msg.value >= messageFee, InsufficientFeeTokenAmount());
        messageId = keccak256(abi.encode(destinationChainSelector));
        Client.Any2EVMMessage memory messageToSend = Client.Any2EVMMessage({
            messageId: messageId,
            sourceChainSelector: destinationChainSelector,
            sender: abi.encode(msg.sender),
            data: message.data,
            destTokenAmounts: new Client.EVMTokenAmount[](0)
        });

        CCIPMessageReceiver(abi.decode(message.receiver, (address))).ccipReceive(messageToSend);
    }
}
