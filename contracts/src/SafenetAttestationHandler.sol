// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

import {ISafenetAttestationHandler} from "./interfaces/ISafenetAttestationHandler.sol";
import {IMessageReceiver} from "./interfaces/IMessageReceiver.sol";
import {IMessageSender} from "./interfaces/IMessageSender.sol";
import {IRecorder} from "./interfaces/IRecorder.sol";
import {ISafe} from "./interfaces/ISafe.sol";
import {Attestation} from "./libraries/Attestation.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ISafenetProtocolGuarantees} from "./interfaces/ISafenetProtocolGuarantees.sol";
import {ISafenetUserGuaranteesHandler} from "./interfaces/ISafenetUserGuaranteesHandler.sol";
import {Settlement} from "./libraries/Settlement.sol";

/**
 * @title Safenet Attestation Handler
 * @notice The attestation handler collects recorded attestations from supported Safenet chains.
 */
contract SafenetAttestationHandler is ISafenetAttestationHandler, IMessageReceiver, Ownable {
    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    uint256 public delay;

    /**
     * @inheritdoc ISafenetAttestationHandler
     * @dev Core guarantees are always installed on accounts and cannot be uninstalled.
     */
    ISafenetProtocolGuarantees public protocolGuarantees;

    /**
     * @inheritdoc ISafenetAttestationHandler
     * @dev User guarantees are installed on accounts and can be uninstalled by safe itself.
     */
    ISafenetUserGuaranteesHandler public userGuaranteesHandler;

    /**
     * @notice Gets the timestamp after which the protocol guarantee can be updated.
     */
    ProtocolGuaranteesConfig public changeProtocolGuarantees;

    /**
     * @notice Gets the timestamp after which the protocol guarantee can be updated.
     */
    mapping(address userGuaranteesHandler => uint256 timestamp) public changeUserGuaranteesHandler;

    /**
     * @notice Mapping of recorded attestation hashes known to the attestation handler.
     */
    mapping(bytes32 attestationHash => bool recorded) private attestations;

    /**
     * @notice Mapping of trusted message channels for receiving message from Entrypoint in different chains.
     */
    mapping(uint256 chainId => mapping(address entryPoint => address messageChannel)) public messageChannels;

    /**
     * @notice Mapping of settlement channels for sending message to settlement contracts in different chains.
     */
    mapping(uint256 chainId => SettlementChannel) public settlementChannels;

    /**
     * @notice Mapping of the timestamp after which new settlement channels can be updated or added.
     */
    mapping(uint256 chainId => mapping(bytes32 settlementChannelHash => uint256 timestamp))
        public changeSettlementChannels;

    /**
     * @param manager_ The address of the manager that can configure the attestation handler.
     * @param protocolGuarantees_ The protocol guarantee.
     * @param delay_ The delay after which the protocol guarantee & settlement channel can be updated.
     */
    constructor(
        address manager_,
        ISafenetProtocolGuarantees protocolGuarantees_,
        ISafenetUserGuaranteesHandler userGuaranteesHandler_,
        uint256 delay_
    ) Ownable(manager_) {
        delay = delay_;
        _updateProtocolGuarantees(protocolGuarantees_);
        _updateUserGuaranteesHandler(userGuaranteesHandler_);
    }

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
     * @notice Internal function to update the protocol guarantee.
     * @param newProtocolGuarantees The protocol guarantee.
     * @dev Also used within constructor to set the protocol guarantee.
     */
    function _updateProtocolGuarantees(ISafenetProtocolGuarantees newProtocolGuarantees) internal {
        protocolGuarantees = newProtocolGuarantees;
        emit ProtocolGuaranteeUpdated(newProtocolGuarantees);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function scheduleProtocolGuaranteesUpdate(address newProtocolGuarantees) external onlyOwner {
        if (
            changeProtocolGuarantees.timestamp == 0 ||
            changeProtocolGuarantees.protocolGuarantees != newProtocolGuarantees
        ) {
            if (
                !ISafenetProtocolGuarantees(newProtocolGuarantees).supportsInterface(
                    type(ISafenetProtocolGuarantees).interfaceId
                )
            ) {
                revert GuaranteeDoesNotSupportInterface();
            }
            uint256 timestamp = block.timestamp + delay;
            changeProtocolGuarantees = ProtocolGuaranteesConfig(newProtocolGuarantees, timestamp);
            emit ProtocolGuaranteeUpdateScheduled(newProtocolGuarantees, timestamp);
        }
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function updateProtocolGuarantees() external {
        require(changeProtocolGuarantees.timestamp != 0, UpdateNotScheduled());
        require(changeProtocolGuarantees.timestamp <= block.timestamp, UpdateNotReadyYet());
        address newProtocolGuarantees = changeProtocolGuarantees.protocolGuarantees;
        changeProtocolGuarantees.protocolGuarantees = address(0);
        changeProtocolGuarantees.timestamp = 0;
        _updateProtocolGuarantees(ISafenetProtocolGuarantees(newProtocolGuarantees));
    }

    /**
     * @notice Internal function to update the user guarantees handler.
     * @param newUserGuaranteesHandler The user guarantees handler.
     * @dev Also used within constructor to set the user guarantees handler.
     */
    function _updateUserGuaranteesHandler(ISafenetUserGuaranteesHandler newUserGuaranteesHandler) internal {
        userGuaranteesHandler = newUserGuaranteesHandler;
        emit UserGuaranteesHandlerUpdated(newUserGuaranteesHandler);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function scheduleUserGuaranteesHandlerUpdate(address newUserGuaranteesHandler) external onlyOwner {
        if (changeUserGuaranteesHandler[newUserGuaranteesHandler] == 0) {
            require(address(newUserGuaranteesHandler) != address(0), InvalidUserGuaranteesHandler());
            uint256 timestamp = block.timestamp + delay;
            changeUserGuaranteesHandler[newUserGuaranteesHandler] = timestamp;
            emit UserGuaranteesHandlerUpdateScheduled(newUserGuaranteesHandler, timestamp);
        }
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function updateUserGuaranteesHandler(address newUserGuaranteesHandler) external {
        require(changeUserGuaranteesHandler[newUserGuaranteesHandler] != 0, UpdateNotScheduled());
        require(changeUserGuaranteesHandler[newUserGuaranteesHandler] <= block.timestamp, UpdateNotReadyYet());
        changeUserGuaranteesHandler[newUserGuaranteesHandler] = 0;
        _updateUserGuaranteesHandler(ISafenetUserGuaranteesHandler(newUserGuaranteesHandler));
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function trustMessageChannel(uint256 chainId, address entryPoint, address messageChannel) external onlyOwner {
        messageChannels[chainId][entryPoint] = messageChannel;
        emit MessageChannelTrusted(chainId, entryPoint, messageChannel);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function scheduleAddingSettlementChannel(
        uint256 chainId,
        SettlementChannel memory settlementChannel
    ) external onlyOwner {
        bytes32 settlementChannelHash = keccak256(abi.encode(settlementChannel));
        if (changeSettlementChannels[chainId][settlementChannelHash] == 0) {
            uint256 timestamp = block.timestamp + delay;
            changeSettlementChannels[chainId][settlementChannelHash] = timestamp;
            emit SettlementChannelUpdateScheduled(chainId, settlementChannel, timestamp);
        }
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function addSettlementChannel(uint256 chainId, SettlementChannel memory settlementChannel) external {
        bytes32 settlementChannelHash = keccak256(abi.encode(settlementChannel));
        require(changeSettlementChannels[chainId][settlementChannelHash] != 0, UpdateNotScheduled());
        require(changeSettlementChannels[chainId][settlementChannelHash] <= block.timestamp, UpdateNotReadyYet());
        changeSettlementChannels[chainId][settlementChannelHash] = 0;
        settlementChannels[chainId] = settlementChannel;
        emit SettlementChannelAdded(chainId, settlementChannel);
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

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function proveProtocolGuarantee(Attestation.Handle memory attestationHandle, bytes calldata data) external {
        protocolGuarantees.prove(attestationHandle, data);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function bridgeVerificationReceipt(Attestation.V1 memory attestation) external {
        bytes32 attestationDomainSeparator = Attestation.getDomainSeparator(block.chainid, address(this));
        bytes32 attestationHash = Attestation.getAttestationHash(attestationDomainSeparator, attestation);

        // Question: Should there be a check to see if this attestation hash receipt is already propagated to debit chains?
        // Or this is the responsibility of the settlement contract? Or both?

        // Check if the attestation hash is recorded in the attestation handler
        require(attestations[attestationHash], AttestationNotRecorded());

        Attestation.Handle memory attestationHandle = Attestation.Handle(
            attestationHash,
            attestation.safe,
            attestation.timestamp
        );

        // Check if the protocol guarantee is proven
        require(
            protocolGuarantees.isAttestationProvenNow(attestationHandle),
            ProtocolGuaranteeNotProven(protocolGuarantees)
        );

        // Check if the user guarantee is proven
        require(userGuaranteesHandler.isAttestationProvenNow(attestationHandle), UserGuaranteeNotProven());

        // Send the settlement hash to the settlement contract in the debit chains
        for (uint256 i = 0; i < attestation.debits.length; i++) {
            SettlementChannel memory settlementChannel = settlementChannels[attestation.debits[i].chainId];
            bytes32 settlementDomainSeparator = Settlement.getDomainSeparator(
                attestation.debits[i].chainId,
                settlementChannel.settlementContract
            );
            Settlement.V1 memory settlement = Settlement.getSettlementFromAttestation(
                attestationDomainSeparator,
                attestation,
                i
            );
            IMessageSender(settlementChannel.messageSender).send(
                settlementChannel.settlementContract,
                abi.encode(Settlement.getSettlementHash(settlementDomainSeparator, settlement))
            );
        }
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function attestationRecorded(bytes32 attestationHash) external view returns (bool) {
        return attestations[attestationHash];
    }
}
