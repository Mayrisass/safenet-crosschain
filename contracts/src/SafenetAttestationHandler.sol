// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

import {ISafenetAttestationHandler} from "./interfaces/ISafenetAttestationHandler.sol";
import {IMessageReceiver} from "./interfaces/IMessageReceiver.sol";
import {IRecorder} from "./interfaces/IRecorder.sol";
import {ISafe} from "./interfaces/ISafe.sol";
import {Attestation} from "./libraries/Attestation.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";

/**
 * @title Safenet Attestation Handler
 * @notice The attestation handler collects recorded attestations from supported Safenet chains.
 */
contract SafenetAttestationHandler is ISafenetAttestationHandler, IMessageReceiver, Ownable {
    /**
     * @notice Mapping of recorded attestation hashes known to the attestation handler.
     */
    mapping(bytes32 attestationHash => bool recorded) public attestations;

    /**
     * @notice Mapping of trusted message channels for receiving .
     */
    mapping(uint256 chainId => mapping(address entryPoint => address messageChannel)) public messageChannels;

    /**
     * @notice Received a message from an untrusted source.
     */
    error UntrustedMessage();

    /**
     * @param manager The address of the manager that can configure the attestation handler.
     */
    constructor(address manager) Ownable(manager) {}

    /**
     * @notice Ensure that a message is trusted.
     * @param chainId The ID of the chain where the message originated.
     * @param from The sender of the message.
     */
    modifier onlyTrustedMessage(uint256 chainId, address from) {
        require(messageChannels[chainId][from] == msg.sender, UntrustedMessage());
        _;
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function trustMessageChannel(uint256 chainId, address entryPoint, address messageChannel) external onlyOwner {
        messageChannels[chainId][entryPoint] = messageChannel;
        emit MessageChannelTrusted(chainId, entryPoint, messageChannel);
    }

    /**
     * @inheritdoc IMessageReceiver
     */
    function receiveMessage(
        uint256 chainId,
        address from,
        bytes memory data
    ) external override onlyTrustedMessage(chainId, from) {
        bytes32 attestationHash = abi.decode(data, (bytes32));
        attestations[attestationHash] = true;
        emit SafenetAttestationRecorded(attestationHash);
    }
}
