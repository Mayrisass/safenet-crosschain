// SPDX-License-Identifier: LGPL-3.0-only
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
     * @notice Mapping of recorded entrypoints known to the attestation handler.
     */
    mapping(uint256 chainId => address entryPoint) public entryPoints;

    /**
     * @notice Mapping of the timestamp after which new entrypoints can be updated or added.
     */
    mapping(uint256 chainId => EntryPointsUpdateConfig) public scheduledEntryPointsUpdate;

    /**
     * @notice Mapping of recorded attestation hashes known to the attestation handler.
     */
    mapping(bytes32 attestationHash => AttestationData attestationData) private _attestationDatas;

    /**
     * @notice Mapping of settlement channels for sending messages to settlement contracts in different chains.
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
     * @inheritdoc ISafenetAttestationHandler
     */
    function initializer(
        uint256[] calldata _chainIds,
        address[] calldata _entryPoints,
        SettlementChannel[] calldata _settlementChannels
    ) external onlyOwner {
        // EntryPoint for the home chain can only be zero address in an uninitialized contract.
        // Once an entryPoint is set, it cannot be zeroed out.
        require(entryPoints[block.chainid] == address(0), InitializerAlreadyCalled());

        require(_chainIds.length == _entryPoints.length, InvalidParameterLength());
        require(_chainIds.length == _settlementChannels.length, InvalidParameterLength());

        for (uint256 i = 0; i < _chainIds.length; i++) {
            entryPoints[_chainIds[i]] = _entryPoints[i];
            settlementChannels[_chainIds[i]] = _settlementChannels[i];
        }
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
        ProtocolGuaranteesUpdateConfig memory config = scheduledProtocolGuaranteesUpdate;
        require(config.timestamp == 0 || config.protocolGuarantees != newProtocolGuarantees, UpdateAlreadyScheduled());
        require(
            ISafenetGuarantee(newProtocolGuarantees).supportsInterface(type(ISafenetGuarantee).interfaceId),
            GuaranteeDoesNotSupportInterface()
        );
        config = ProtocolGuaranteesUpdateConfig(newProtocolGuarantees, block.timestamp + DELAY);
        scheduledProtocolGuaranteesUpdate = config;
        emit ProtocolGuaranteesUpdateScheduled(config);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function finalizeProtocolGuaranteesUpdate() external {
        ProtocolGuaranteesUpdateConfig memory config = scheduledProtocolGuaranteesUpdate;
        require(config.timestamp != 0, UpdateNotScheduled());
        require(config.timestamp <= block.timestamp, UpdateNotReadyYet());
        scheduledProtocolGuaranteesUpdate = ProtocolGuaranteesUpdateConfig(address(0), 0);
        _finalizeProtocolGuaranteesUpdate(ISafenetGuarantee(config.protocolGuarantees));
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
        UserGuaranteesHandlerUpdateConfig memory config = scheduledUserGuaranteesHandlerUpdate;
        require(
            config.timestamp == 0 || config.userGuaranteesHandler != newUserGuaranteesHandler,
            UpdateAlreadyScheduled()
        );
        require(newUserGuaranteesHandler != address(0), InvalidUserGuaranteesHandler());
        config = UserGuaranteesHandlerUpdateConfig(newUserGuaranteesHandler, block.timestamp + DELAY);
        scheduledUserGuaranteesHandlerUpdate = config;
        emit UserGuaranteesHandlerUpdateScheduled(config);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function finalizeUserGuaranteesHandlerUpdate() external {
        UserGuaranteesHandlerUpdateConfig memory config = scheduledUserGuaranteesHandlerUpdate;
        require(config.timestamp != 0, UpdateNotScheduled());
        require(config.timestamp <= block.timestamp, UpdateNotReadyYet());
        scheduledUserGuaranteesHandlerUpdate = UserGuaranteesHandlerUpdateConfig(address(0), 0);
        _finalizeUserGuaranteesHandlerUpdate(ISafenetUserGuaranteesHandler(config.userGuaranteesHandler));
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
        EntryPointsUpdateConfig memory config = scheduledEntryPointsUpdate[chainId];
        require(config.timestamp != 0, UpdateNotScheduled());
        require(config.timestamp <= block.timestamp, UpdateNotReadyYet());
        scheduledEntryPointsUpdate[chainId] = EntryPointsUpdateConfig(address(0), 0);
        entryPoints[chainId] = config.entryPoint;
        emit EntryPointUpdated(chainId, config.entryPoint);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function scheduleAddingSettlementChannelUpdate(
        uint256 chainId,
        SettlementChannel calldata settlementChannel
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
    function finalizeSettlementChannelUpdate(uint256 chainId, SettlementChannel calldata settlementChannel) external {
        bytes32 settlementChannelHash = keccak256(abi.encode(settlementChannel));
        uint256 configTimestamp = scheduledSettlementChannelsUpdate[chainId][settlementChannelHash];
        require(configTimestamp != 0, UpdateNotScheduled());
        require(configTimestamp <= block.timestamp, UpdateNotReadyYet());
        scheduledSettlementChannelsUpdate[chainId][settlementChannelHash] = 0;
        settlementChannels[chainId] = settlementChannel;
        emit SettlementChannelAdded(chainId, settlementChannel);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function scheduleMessageSenderUpdate(address newMessageSender) external onlyOwner {
        MessageSenderUpdateConfig memory config = scheduledMessageSenderUpdate;
        require(config.timestamp == 0 || config.messageSender != newMessageSender, UpdateAlreadyScheduled());
        require(newMessageSender != address(0), InvalidMessageSender());
        config = MessageSenderUpdateConfig(newMessageSender, block.timestamp + DELAY);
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
        MessageSenderUpdateConfig memory config = scheduledMessageSenderUpdate;
        require(config.timestamp != 0, UpdateNotScheduled());
        require(config.timestamp <= block.timestamp, UpdateNotReadyYet());
        scheduledMessageSenderUpdate = MessageSenderUpdateConfig(address(0), 0);
        _finalizeMessageSenderUpdate(config.messageSender);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function scheduleMessageReceiverUpdate(address newMessageReceiver) external onlyOwner {
        MessageReceiverUpdateConfig memory config = scheduledMessageReceiverUpdate;
        require(config.timestamp == 0 || config.messageReceiver != newMessageReceiver, UpdateAlreadyScheduled());
        require(newMessageReceiver != address(0), InvalidMessageReceiver());
        config = MessageReceiverUpdateConfig(newMessageReceiver, block.timestamp + DELAY);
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
        MessageReceiverUpdateConfig memory config = scheduledMessageReceiverUpdate;
        require(config.timestamp != 0, UpdateNotScheduled());
        require(config.timestamp <= block.timestamp, UpdateNotReadyYet());
        scheduledMessageReceiverUpdate = MessageReceiverUpdateConfig(address(0), 0);
        _finalizeMessageReceiverUpdate(config.messageReceiver);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function bridgeVerificationReceipt(Attestation.V1 calldata attestation) external payable {
        bytes32 attestationDomainSeparator = Attestation.getDomainSeparator(block.chainid, address(this));
        bytes32 attestationHash = Attestation.getAttestationHash(attestationDomainSeparator, attestation);

        AttestationData memory attestationData = _attestationDatas[attestationHash];

        // Check if the attestation hash is recorded in the attestation handler
        require(attestationData.recorded, AttestationNotRecorded());

        // Check if the attestation is already bridged
        require(!attestationData.bridged, AttestationAlreadyBridged());
        _attestationDatas[attestationHash].bridged = true;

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

        // Accummulator for the message fee
        uint256 totalMessageFee;

        // Send the settlement hash to the settlement contract in the settlement chains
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

            uint256 messageFee = messageSender.getMessageFee(
                attestation.debits[i].chainId,
                settlementChannel.messageReceiver,
                data
            );
            totalMessageFee += messageFee;

            messageSender.sendMessage{value: messageFee}(
                attestation.debits[i].chainId, // Settlement Chain ID where the debit should occur.
                settlementChannel.messageReceiver, // Message Receiver in the settlement chain.
                data
            );
        }
        require(msg.value >= totalMessageFee, InsufficientMessageFee());
    }

    /**
     * @inheritdoc IMessageProcessor
     */
    function processMessageFromReceiver(
        uint256 chainId,
        address from,
        bytes calldata data
    ) external onlyTrustedReceiver {
        require(from == entryPoints[chainId], InvalidSender(from));
        require(data.length == 32, InvalidCrossChainMessageDataLength());

        bytes32 attestationHash;
        /* solhint-disable no-inline-assembly */
        // abi.decode(data, (bytes32));
        assembly ("memory-safe") {
            attestationHash := calldataload(data.offset)
        }
        /* solhint-enable no-inline-assembly */
        _attestationDatas[attestationHash].recorded = true;

        emit SafenetAttestationRecorded(attestationHash);
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function attestationRecorded(bytes32 attestationHash) external view returns (bool) {
        return _attestationDatas[attestationHash].recorded;
    }

    /**
     * @inheritdoc ISafenetAttestationHandler
     */
    function attestationBridged(bytes32 attestationHash) external view returns (bool) {
        return _attestationDatas[attestationHash].bridged;
    }
}
