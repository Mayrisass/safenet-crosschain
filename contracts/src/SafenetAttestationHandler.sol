// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

import {ISafenetAttestationHandler} from "./interfaces/ISafenetAttestationHandler.sol";
import {IMessageSender} from "./interfaces/IMessageSender.sol";
import {IMessageProcessor} from "./interfaces/IMessageProcessor.sol";
import {Attestation} from "./libraries/Attestation.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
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
     * @notice Gets the new protocol guarantee & timestamp after which the protocol guarantee can be updated.
     */
    ProtocolGuaranteesUpdateConfig public scheduledProtocolGuaranteesUpdate;

    /**
     * @inheritdoc ISafenetAttestationHandler
     * @dev User guarantees are installed on accounts and can be uninstalled by safe itself.
     */
    ISafenetUserGuaranteesHandler public userGuaranteesHandler;

    /**
     * @notice Gets the new user guarantees handler & timestamp after which the user guarantees handler can be updated.
     */
    UserGuaranteesHandlerUpdateConfig public scheduledUserGuaranteesHandlerUpdate;

    /**
     * @notice ISafenetAttestationHandler
     */
    IMessageSender public messageSender;

    /**
     * @notice Gets the timestamp after which the message sender can be updated.
     */
    MessageSenderUpdateConfig public scheduledMessageSenderUpdate;

    /**
     * @notice ISafenetAttestationHandler
     * @dev We are using address instead of IMessageReceiver to avoid casting.
     */
    address public messageReceiver;

    /**
     * @notice Gets the timestamp after which the message receiver can be updated.
     */
    MessageReceiverUpdateConfig public scheduledMessageReceiverUpdate;

    /**
     * @notice Mapping of recorded entry points known to the attestation handler.
     */
    mapping(uint256 chainId => address entryPoint) public entryPoints;

    /**
     * @notice Mapping of the timestamp after which new entry points can be updated or added.
     */
    mapping(uint256 chainId => EntryPointsUpdateConfig) public scheduledEntryPointsUpdate;

    /**
     * @notice Mapping of recorded attestation hashes known to the attestation handler.
     */
    mapping(bytes32 attestationHash => bool recorded) private _attestations;

    /**
     * @notice Mapping of settlement channels for sending message to settlement contracts in different chains.
     */
    mapping(uint256 chainId => SettlementChannel) public settlementChannels;

    /**
     * @notice Mapping of the timestamp after which new settlement channels can be updated or added.
     */
    mapping(uint256 chainId => mapping(bytes32 settlementChannelHash => uint256 timestamp))
        public scheduledSettlementChannelsUpdate;

    /**
     * @param _owner The address of the owner that can configure the attestation handler.
     * @param _protocolGuarantees The protocol guarantees.
     * @param _userGuaranteesHandler The user guarantees handler.
     * @param _messageSender The message sender.
     * @param _messageReceiver The message receiver.
     * @param _delay The delay after which the protocol guarantee & settlement channel can be updated.
     */
    constructor(
        address _owner,
        ISafenetGuarantee _protocolGuarantees,
        ISafenetUserGuaranteesHandler _userGuaranteesHandler,
        address _messageSender,
        address _messageReceiver,
        uint256 _delay
    ) Ownable(_owner) {
        DELAY = _delay;
        _finalizeProtocolGuaranteesUpdate(_protocolGuarantees);
        _finalizeUserGuaranteesHandlerUpdate(_userGuaranteesHandler);
        _finalizeMessageSenderUpdate(_messageSender);
        _finalizeMessageReceiverUpdate(_messageReceiver);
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
    function _finalizeProtocolGuaranteesUpdate(ISafenetGuarantee newProtocolGuarantees) internal {
        protocolGuarantees = newProtocolGuarantees;
        emit ProtocolGuaranteesUpdated(newProtocolGuarantees);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function scheduleProtocolGuaranteesUpdate(address newProtocolGuarantees) external onlyOwner {
        require(
            scheduledProtocolGuaranteesUpdate.timestamp == 0 ||
                scheduledProtocolGuaranteesUpdate.protocolGuarantees != newProtocolGuarantees,
            UpdateAlreadyScheduled()
        );
        require(
            ISafenetGuarantee(newProtocolGuarantees).supportsInterface(type(ISafenetGuarantee).interfaceId),
            GuaranteeDoesNotSupportInterface()
        );
        ProtocolGuaranteesUpdateConfig memory config = ProtocolGuaranteesUpdateConfig(
            newProtocolGuarantees,
            block.timestamp + DELAY
        );
        scheduledProtocolGuaranteesUpdate = config;
        emit ProtocolGuaranteesUpdateScheduled(config);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function finalizeProtocolGuaranteesUpdate() external {
        require(scheduledProtocolGuaranteesUpdate.timestamp != 0, UpdateNotScheduled());
        require(scheduledProtocolGuaranteesUpdate.timestamp <= block.timestamp, UpdateNotReadyYet());
        address newProtocolGuarantees = scheduledProtocolGuaranteesUpdate.protocolGuarantees;
        scheduledProtocolGuaranteesUpdate = ProtocolGuaranteesUpdateConfig(address(0), 0);
        _finalizeProtocolGuaranteesUpdate(ISafenetGuarantee(newProtocolGuarantees));
    }

    /**
     * @notice Internal function to update the user guarantees handler.
     * @param newUserGuaranteesHandler The user guarantees handler.
     * @dev Also used within constructor to set the user guarantees handler.
     */
    function _finalizeUserGuaranteesHandlerUpdate(ISafenetUserGuaranteesHandler newUserGuaranteesHandler) internal {
        userGuaranteesHandler = newUserGuaranteesHandler;
        emit UserGuaranteesHandlerUpdated(newUserGuaranteesHandler);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function scheduleUserGuaranteesHandlerUpdate(address newUserGuaranteesHandler) external onlyOwner {
        require(
            scheduledUserGuaranteesHandlerUpdate.timestamp == 0 ||
                scheduledUserGuaranteesHandlerUpdate.userGuaranteesHandler != newUserGuaranteesHandler,
            UpdateAlreadyScheduled()
        );
        require(newUserGuaranteesHandler != address(0), InvalidUserGuaranteesHandler());
        UserGuaranteesHandlerUpdateConfig memory config = UserGuaranteesHandlerUpdateConfig(
            newUserGuaranteesHandler,
            block.timestamp + DELAY
        );
        scheduledUserGuaranteesHandlerUpdate = config;
        emit UserGuaranteesHandlerUpdateScheduled(config);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function finalizeUserGuaranteesHandlerUpdate() external {
        require(scheduledUserGuaranteesHandlerUpdate.timestamp != 0, UpdateNotScheduled());
        require(scheduledUserGuaranteesHandlerUpdate.timestamp <= block.timestamp, UpdateNotReadyYet());
        address newUserGuaranteesHandler = scheduledUserGuaranteesHandlerUpdate.userGuaranteesHandler;
        scheduledUserGuaranteesHandlerUpdate = UserGuaranteesHandlerUpdateConfig(address(0), 0);
        _finalizeUserGuaranteesHandlerUpdate(ISafenetUserGuaranteesHandler(newUserGuaranteesHandler));
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function scheduleEntryPointUpdate(uint256 chainId, address entryPoint) external onlyOwner {
        require(scheduledEntryPointsUpdate[chainId].timestamp == 0, UpdateAlreadyScheduled());
        require(entryPoint != address(0), InvalidEntryPoint());
        EntryPointsUpdateConfig memory config = EntryPointsUpdateConfig(entryPoint, block.timestamp + DELAY);
        scheduledEntryPointsUpdate[chainId] = config;
        emit EntryPointUpdateScheduled(chainId, config);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function finalizeEntryPointUpdate(uint256 chainId) external {
        require(scheduledEntryPointsUpdate[chainId].timestamp != 0, UpdateNotScheduled());
        require(scheduledEntryPointsUpdate[chainId].timestamp <= block.timestamp, UpdateNotReadyYet());
        address newEntryPoint = scheduledEntryPointsUpdate[chainId].entryPoint;
        scheduledEntryPointsUpdate[chainId] = EntryPointsUpdateConfig(address(0), 0);
        entryPoints[chainId] = newEntryPoint;
        emit EntryPointUpdated(chainId, newEntryPoint);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function scheduleAddingSettlementChannelUpdate(
        uint256 chainId,
        SettlementChannel memory settlementChannel
    ) external onlyOwner {
        bytes32 settlementChannelHash = keccak256(abi.encode(settlementChannel));
        require(scheduledSettlementChannelsUpdate[chainId][settlementChannelHash] == 0, UpdateAlreadyScheduled());
        uint256 timestamp = block.timestamp + DELAY;
        scheduledSettlementChannelsUpdate[chainId][settlementChannelHash] = timestamp;
        emit SettlementChannelUpdateScheduled(chainId, settlementChannel, timestamp);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function finalizeSettlementChannelUpdate(uint256 chainId, SettlementChannel memory settlementChannel) external {
        bytes32 settlementChannelHash = keccak256(abi.encode(settlementChannel));
        require(scheduledSettlementChannelsUpdate[chainId][settlementChannelHash] != 0, UpdateNotScheduled());
        require(
            scheduledSettlementChannelsUpdate[chainId][settlementChannelHash] <= block.timestamp,
            UpdateNotReadyYet()
        );
        scheduledSettlementChannelsUpdate[chainId][settlementChannelHash] = 0;
        settlementChannels[chainId] = settlementChannel;
        emit SettlementChannelAdded(chainId, settlementChannel);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function scheduleMessageSenderUpdate(address newMessageSender) external onlyOwner {
        require(
            scheduledMessageSenderUpdate.timestamp == 0 ||
                scheduledMessageSenderUpdate.messageSender != newMessageSender,
            UpdateAlreadyScheduled()
        );
        require(newMessageSender != address(0), InvalidMessageSender());
        MessageSenderUpdateConfig memory config = MessageSenderUpdateConfig(newMessageSender, block.timestamp + DELAY);
        scheduledMessageSenderUpdate = config;
        emit MessageSenderUpdateScheduled(config);
    }

    /**
     * @notice Internal function to update the message sender.
     * @param newMessageSender The message sender.
     * @dev Also used within constructor to set the message sender.
     */
    function _finalizeMessageSenderUpdate(address newMessageSender) internal {
        messageSender = IMessageSender(newMessageSender);
        emit MessageSenderUpdated(newMessageSender);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function finalizeMessageSenderUpdate() external {
        require(scheduledMessageSenderUpdate.timestamp != 0, UpdateNotScheduled());
        require(scheduledMessageSenderUpdate.timestamp <= block.timestamp, UpdateNotReadyYet());
        address newMessageSender = scheduledMessageSenderUpdate.messageSender;
        scheduledMessageSenderUpdate = MessageSenderUpdateConfig(address(0), 0);
        _finalizeMessageSenderUpdate(newMessageSender);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function scheduleMessageReceiverUpdate(address newMessageReceiver) external onlyOwner {
        require(
            scheduledMessageReceiverUpdate.timestamp == 0 ||
                scheduledMessageReceiverUpdate.messageReceiver != newMessageReceiver,
            UpdateAlreadyScheduled()
        );
        require(newMessageReceiver != address(0), InvalidMessageReceiver());
        MessageReceiverUpdateConfig memory config = MessageReceiverUpdateConfig(
            newMessageReceiver,
            block.timestamp + DELAY
        );
        scheduledMessageReceiverUpdate = config;
        emit MessageReceiverUpdateScheduled(config);
    }

    /**
     * @notice Internal function to update the message receiver.
     * @param newMessageReceiver The message receiver.
     * @dev Also used within constructor to set the message receiver.
     */
    function _finalizeMessageReceiverUpdate(address newMessageReceiver) internal {
        messageReceiver = newMessageReceiver;
        emit MessageReceiverUpdated(newMessageReceiver);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function finalizeMessageReceiverUpdate() external {
        require(scheduledMessageReceiverUpdate.timestamp != 0, UpdateNotScheduled());
        require(scheduledMessageReceiverUpdate.timestamp <= block.timestamp, UpdateNotReadyYet());
        address newMessageReceiver = scheduledMessageReceiverUpdate.messageReceiver;
        scheduledMessageReceiverUpdate = MessageReceiverUpdateConfig(address(0), 0);
        _finalizeMessageReceiverUpdate(newMessageReceiver);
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
        require(_attestations[attestationHash], AttestationNotRecorded());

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
        _attestations[attestationHash] = true;

        emit SafenetAttestationRecorded(attestationHash);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function attestationRecorded(bytes32 attestationHash) external view returns (bool) {
        return _attestations[attestationHash];
    }
}
