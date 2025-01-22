// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

import {IMessageSender} from "../interfaces/IMessageSender.sol";

contract TestMessageSender is IMessageSender {
    uint256 public chainId;
    mapping(address to => uint256 index) public receiveIndex;
    mapping(address to => mapping(uint256 index => bytes data)) public receivedData;

    event MessageReceived(address indexed to, uint256 indexed index, bytes data);

    function setChainId(uint256 _chainId) external {
        chainId = _chainId;
    }

    function destinationChain() external view override returns (uint256) {
        return chainId;
    }

    function send(address to, bytes memory data) external override {
        uint256 index = ++receiveIndex[to]; // Index starts from 1
        receivedData[to][index] = data;
        emit MessageReceived(to, index, data);
    }
}
