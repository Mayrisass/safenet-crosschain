// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

import {ISafenetAttestationHandler} from "./interfaces/ISafenetAttestationHandler.sol";
import {IMessageSender} from "./interfaces/IMessageSender.sol";
import {IMessageProcessor} from "./interfaces/IMessageProcessor.sol";
import {IRecorder} from "./interfaces/IRecorder.sol";
import {ISafe} from "./interfaces/ISafe.sol";
import {Attestation} from "./libraries/Attestation.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";
import {ISafenetGuarantee} from "./interfaces/ISafenetGuarantee.sol";
import {ISafenetUserGuaranteesHandler} from "./interfaces/ISafenetUserGuaranteesHandler.sol";
import {Settlement} from "./libraries/Settlement.sol";

/**
 * @title Safenet Attestation Handler
 * @notice The attestation handler collects recorded attestations from supported Safenet chains.
 */
contract SafenetAttestationHandler is ISafenetAttestationHandler, IMessageProcessor, Ownable {
    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    uint256 public immutable DELAY;

    /**
     * @inheritdoc ISafenetAttestationHandler
     * @dev Protocol guarantees are always installed on accounts and cannot be uninstalled.
     */
    ISafenetGuarantee public protocolGuarantees;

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
     * @notice ISafenetAttestationHandler
     */
    IMessageSender public messageSender;

    /**
     * @notice Gets the timestamp after which the message sender can be updated.
     */
    MessageSenderUpdateConfig public changeMessageSender;

    /**
     * @notice ISafenetAttestationHandler
     * @dev We are using address instead of IMessageReceiver to avoid casting.
     */
    address public messageReceiver;

    /**
     * @notice Gets the timestamp after which the message receiver can be updated.
     */
    MessageReceiverUpdateConfig public changeMessageReceiver;

    /**
     * @notice Gets the timestamp after which the protocol guarantee can be updated.
     */
    mapping(address userGuaranteesHandler => uint256 timestamp) public changeUserGuaranteesHandler;

    /**
     * @notice Mapping of recorded entry points known to the attestation handler.
     */
    mapping(uint256 chainId => address entryPoint) public entryPoints;

    /**
     * @notice Mapping of the timestamp after which new entry points can be updated or added.
     */
    mapping(uint256 chainId => mapping(address entryPoint => uint256 timestamp)) public changeEntryPoints;

    /**
     * @notice Mapping of recorded attestation hashes known to the attestation handler.
     */
    mapping(bytes32 attestationHash => bool recorded) private attestations;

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
     * @param protocolGuarantees_ The protocol guarantees.
     * @param userGuaranteesHandler_ The user guarantees handler.
     * @param delay_ The delay after which the protocol guarantee & settlement channel can be updated.
     */
    constructor(
        address manager_,
        ISafenetGuarantee protocolGuarantees_,
        ISafenetUserGuaranteesHandler userGuaranteesHandler_,
        address messageSender_,
        address messageReceiver_,
        uint256 delay_
    ) Ownable(manager_) {
        DELAY = delay_;
        _updateProtocolGuarantees(protocolGuarantees_);
        _updateUserGuaranteesHandler(userGuaranteesHandler_);
        _updateMessageSender(messageSender_);
        _updateMessageReceiver(messageReceiver_);
    }

    /**
     * @notice Ensure that a message is coming from trusted receiver.
     */
    modifier onlyTrustedReceiver() {
        require(messageReceiver == msg.sender, UntrustedReceiver());
        _;
    }

    /**
     * @notice Internal function to update the protocol guarantee.
     * @param newProtocolGuarantees The protocol guarantee.
     * @dev Also used within constructor to set the protocol guarantee.
     */
    function _updateProtocolGuarantees(ISafenetGuarantee newProtocolGuarantees) internal {
        protocolGuarantees = newProtocolGuarantees;
        emit ProtocolGuaranteesUpdated(newProtocolGuarantees);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function scheduleProtocolGuaranteesUpdate(address newProtocolGuarantees) external onlyOwner {
        if (
            changeProtocolGuarantees.timestamp == 0 ||
            changeProtocolGuarantees.protocolGuarantees != newProtocolGuarantees
        ) {
            if (!ISafenetGuarantee(newProtocolGuarantees).supportsInterface(type(ISafenetGuarantee).interfaceId)) {
                revert GuaranteeDoesNotSupportInterface();
            }
            uint256 timestamp = block.timestamp + DELAY;
            changeProtocolGuarantees = ProtocolGuaranteesConfig(newProtocolGuarantees, timestamp);
            emit ProtocolGuaranteesUpdateScheduled(newProtocolGuarantees, timestamp);
        }
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function updateProtocolGuarantees() external {
        require(changeProtocolGuarantees.timestamp != 0, UpdateNotScheduled());
        require(changeProtocolGuarantees.timestamp <= block.timestamp, UpdateNotReadyYet());
        address newProtocolGuarantees = changeProtocolGuarantees.protocolGuarantees;
        changeProtocolGuarantees = ProtocolGuaranteesConfig(address(0), 0);
        _updateProtocolGuarantees(ISafenetGuarantee(newProtocolGuarantees));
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
            uint256 timestamp = block.timestamp + DELAY;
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
    function scheduleEntryPointUpdate(uint256 chainId, address entryPoint) external onlyOwner {
        require(entryPoint != address(0), InvalidEntryPoint());
        require(changeEntryPoints[chainId][entryPoint] == 0, UpdateAlreadyScheduled());
        uint256 timestamp = block.timestamp + DELAY;
        changeEntryPoints[chainId][entryPoint] = timestamp;
        emit EntryPointUpdateScheduled(chainId, entryPoint, timestamp);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function updateEntryPoint(uint256 chainId, address entryPoint) external {
        require(changeEntryPoints[chainId][entryPoint] != 0, UpdateNotScheduled());
        require(changeEntryPoints[chainId][entryPoint] <= block.timestamp, UpdateNotReadyYet());
        changeEntryPoints[chainId][entryPoint] = 0;
        entryPoints[chainId] = entryPoint;
        emit EntryPointUpdated(chainId, entryPoint);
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
            uint256 timestamp = block.timestamp + DELAY;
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
     * @inheritdoc ISafenetAttestationHandler
     */
    function scheduleMessageSenderUpdate(address newMessageSender) external onlyOwner {
        require(
            changeMessageSender.timestamp == 0 || changeMessageSender.messageSender != newMessageSender,
            UpdateAlreadyScheduled()
        );
        require(newMessageSender != address(0), InvalidMessageSender());
        uint256 timestamp = block.timestamp + DELAY;
        changeMessageSender = MessageSenderUpdateConfig(newMessageSender, timestamp);
        emit MessageSenderUpdateScheduled(newMessageSender, timestamp);
    }

    /**
     * @notice Internal function to update the message sender.
     * @param newMessageSender The message sender.
     * @dev Also used within constructor to set the message sender.
     */
    function _updateMessageSender(address newMessageSender) internal {
        messageSender = IMessageSender(newMessageSender);
        emit MessageSenderUpdated(newMessageSender);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function updateMessageSender() external {
        require(changeMessageSender.timestamp != 0, UpdateNotScheduled());
        require(changeMessageSender.timestamp <= block.timestamp, UpdateNotReadyYet());
        address newMessageSender = changeMessageSender.messageSender;
        changeMessageSender = MessageSenderUpdateConfig(address(0), 0);
        _updateMessageSender(newMessageSender);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function scheduleMessageReceiverUpdate(address newMessageReceiver) external onlyOwner {
        require(
            changeMessageReceiver.timestamp == 0 || changeMessageReceiver.messageReceiver != newMessageReceiver,
            UpdateAlreadyScheduled()
        );
        require(newMessageReceiver != address(0), InvalidMessageReceiver());
        uint256 timestamp = block.timestamp + DELAY;
        changeMessageReceiver = MessageReceiverUpdateConfig(newMessageReceiver, timestamp);
        emit MessageReceiverUpdateScheduled(newMessageReceiver, timestamp);
    }

    /**
     * @notice Internal function to update the message receiver.
     * @param newMessageReceiver The message receiver.
     * @dev Also used within constructor to set the message receiver.
     */
    function _updateMessageReceiver(address newMessageReceiver) internal {
        messageReceiver = newMessageReceiver;
        emit MessageReceiverUpdated(newMessageReceiver);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function updateMessageReceiver() external {
        require(changeMessageReceiver.timestamp != 0, UpdateNotScheduled());
        require(changeMessageReceiver.timestamp <= block.timestamp, UpdateNotReadyYet());
        address newMessageReceiver = changeMessageReceiver.messageReceiver;
        changeMessageReceiver = MessageReceiverUpdateConfig(address(0), 0);
        _updateMessageReceiver(newMessageReceiver);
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
    function bridgeVerificationReceipt(Attestation.V1 memory attestation) external payable {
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
            ProtocolGuaranteesNotProven(protocolGuarantees)
        );

        // Check if the user guarantee is proven
        require(userGuaranteesHandler.isAttestationProvenNow(attestationHandle), UserGuaranteeNotProven());

        // Send the settlement hash to the settlement contract in the debit chains
        for (uint256 i = 0; i < attestation.debits.length; i++) {
            Settlement.V1 memory settlement = Settlement.getSettlementFromAttestation(
                attestationDomainSeparator,
                attestation,
                i
            );
            SettlementChannel memory settlementChannel = settlementChannels[attestation.debits[i].chainId];
            bytes32 settlementDomainSeparator = Settlement.getDomainSeparator(
                attestation.debits[i].chainId,
                settlementChannel.settlementContract
            );

            bytes memory data = abi.encode(
                settlementChannel.settlementContract,
                abi.encode(Settlement.getSettlementHash(settlementDomainSeparator, settlement))
            );

            uint256 messageFee = IMessageSender(messageSender).getMessageFee(
                attestation.debits[i].chainId,
                settlementChannel.messageReceiver,
                data
            );
            require(msg.value >= messageFee, InsufficientMessageFee(messageFee));

            IMessageSender(messageSender).sendMessage{value: messageFee}(
                attestation.debits[i].chainId, // Debit Chain ID
                settlementChannel.messageReceiver, // Message Receiver in the debit chain
                data
            );
        }
    }

    /**
     * @inheritdoc IMessageProcessor
     */
    function processMessageFromReceiver(uint256 chainId, address from, bytes memory data) external onlyTrustedReceiver {
        require(from == entryPoints[chainId], InvalidSender(from));
        require(data.length == 32, InvalidCrossChainMessageDataLength());

        bytes32 attestationHash = abi.decode(data, (bytes32));
        attestations[attestationHash] = true;

        emit SafenetAttestationRecorded(attestationHash);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function attestationRecorded(bytes32 attestationHash) external view returns (bool) {
        return attestations[attestationHash];
    }
}
