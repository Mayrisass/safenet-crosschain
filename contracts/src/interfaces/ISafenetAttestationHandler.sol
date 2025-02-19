// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

import {Attestation} from "../libraries/Attestation.sol";
import {ISafenetGuarantee} from "./ISafenetGuarantee.sol";
import {ISafenetUserGuaranteesHandler} from "./ISafenetUserGuaranteesHandler.sol";

/**
 * @title Safenet Attestation Handler Interface
 * @notice Attestation handler for collecting recorded attestation from other Safenet supported chains.
 */
interface ISafenetAttestationHandler {
    /**
     * @notice Attestation data.
     * @custom:member recorded Whether or not the attestation has been recorded.
     * @custom:member bridged Whether or not the attestation has been bridged.
     */
    struct AttestationData {
        bool recorded;
        bool bridged;
    }

    /**
     * @notice Settlement channel for sending messages to settlement contracts in different chains.
     * @custom:member messageReceiver The address of the message receiver in settlement chain.
     * @custom:member settlementContract The address of the settlement contract in settlement chain.
     */
    struct SettlementChannel {
        address messageReceiver;
        address settlementContract;
    }

    /**
     * @notice Protocol Guarantees configuration for updating the protocol guarantees.
     * @custom:member protocolGuarantees The address of the new protocol guarantees.
     * @custom:member timestamp The timestamp after which the update can be executed.
     */
    struct ProtocolGuaranteesUpdateConfig {
        address protocolGuarantees;
        uint256 timestamp;
    }

    /**
     * @notice User Guarantees Handler configuration for updating the user guarantees handler.
     * @custom:member userGuaranteesHandler The address of the new user guarantees handler.
     * @custom:member timestamp The timestamp after which the update can be executed.
     */
    struct UserGuaranteesHandlerUpdateConfig {
        address userGuaranteesHandler;
        uint256 timestamp;
    }

    /**
     * @notice Message Sender configuration for updating the message sender.
     * @custom:member messageSender The address of the new message sender.
     * @custom:member timestamp The timestamp after which the update can be executed.
     */
    struct MessageSenderUpdateConfig {
        address messageSender;
        uint256 timestamp;
    }

    /**
     * @notice Message Receiver configuration for updating the message receiver.
     * @custom:member messageReceiver The address of the new message receiver.
     * @custom:member timestamp The timestamp after which the update can be executed.
     */
    struct MessageReceiverUpdateConfig {
        address messageReceiver;
        uint256 timestamp;
    }

    /**
     * @notice Entry Points configuration for updating the entry points.
     * @custom:member entryPoint The address of the new entry point.
     * @custom:member timestamp The timestamp after which the update can be executed.
     */
    struct EntryPointsUpdateConfig {
        address entryPoint;
        uint256 timestamp;
    }

    /**
     * @notice Event emitted when the protocol guarantee is updated.
     * @param protocolGuarantees The address of the new protocol guarantee.
     */
    event ProtocolGuaranteesUpdated(ISafenetGuarantee protocolGuarantees);

    /**
     * @notice Event emitted when the user guarantees handler is updated.
     * @param userGuaranteesHandler The address of the new user guarantees handler.
     */
    event UserGuaranteesHandlerUpdated(ISafenetUserGuaranteesHandler userGuaranteesHandler);

    /**
     * @notice Event emitted when a new settlement channel is added.
     * @param chainId The ID of the chain where the message has to be sent.
     * @param settlementChannel The trusted settlement channel.
     */
    event SettlementChannelAdded(uint256 chainId, SettlementChannel settlementChannel);

    /**
     * @notice Event for a recorded attestation.
     * @param attestationHash The hash of the attestation.
     */
    event SafenetAttestationRecorded(bytes32 attestationHash);

    /**
     * @notice Event for the update of the protocol guarantee.
     * @param config The configuration for updating the protocol guarantees.
     */
    event ProtocolGuaranteesUpdateScheduled(ProtocolGuaranteesUpdateConfig config);

    /**
     * @notice Event for the update of the settlement channel.
     * @param chainId The chain id of the chain for which the settlement channel is updated/added.
     * @param settlementChannel The settlement channel.
     * @param timestamp The timestamp after which the update can be executed.
     */
    event SettlementChannelUpdateScheduled(uint256 chainId, SettlementChannel settlementChannel, uint256 timestamp);

    /**
     * @notice Event for the update of the user guarantees handler.
     * @param config The configuration for updating the user guarantees handler.
     */
    event UserGuaranteesHandlerUpdateScheduled(UserGuaranteesHandlerUpdateConfig config);

    /**
     * @notice Event for the update of the entrypoint.
     * @param chainSelector The chain selector.
     * @param config The configuration for updating the entrypoints.
     */
    event EntryPointUpdateScheduled(uint256 chainSelector, EntryPointsUpdateConfig config);

    /**
     * @notice Event emitted when a new entrypoint is updated.
     * @param chainSelector The chain selector.
     * @param entryPoint The address of the entrypoint.
     */
    event EntryPointUpdated(uint256 chainSelector, address entryPoint);

    /**
     * @notice Event for the update of the message sender.
     * @param config The configuration for updating the message sender.
     */
    event MessageSenderUpdateScheduled(MessageSenderUpdateConfig config);

    /**
     * @notice Event emitted when the message sender is updated.
     * @param messageSender The address of the new message sender.
     */
    event MessageSenderUpdated(address messageSender);

    /**
     * @notice Event for the update of the message receiver.
     * @param config The configuration for updating the message receiver.
     */
    event MessageReceiverUpdateScheduled(MessageReceiverUpdateConfig config);

    /**
     * @notice Event emitted when the message receiver is updated.
     * @param messageReceiver The address of the new message receiver.
     */
    event MessageReceiverUpdated(address messageReceiver);

    /**
     * @notice Error indicating that the contract is already initialized.
     */
    error InitializerAlreadyCalled();

    /**
     * @notice Error indicating that the parameter length passed in the function is invalid.
     */
    error InvalidParameterLength();

    /**
     * @notice Attempt to register a guarantee that does not support the ISafenetProtocolGuarantees ERC165 interface.
     */
    error GuaranteeDoesNotSupportInterface();

    /**
     * @notice Attempt to register a protocol guarantee which was not scheduled.
     */
    error InvalidProtocolGuarantees();

    /**
     * @notice Attempt to register a attestation handler config which is not scheduled yet.
     * @dev Configs are protocol guarantee, user guarantee handler and settlement channel.
     */
    error UpdateNotScheduled();

    /**
     * @notice Attempt to register a attestation handler config which is not ready yet.
     * @dev Configs are protocol guarantee, user guarantee handler and settlement channel.
     */
    error UpdateNotReadyYet();

    /**
     * @notice Attempt to register an invalid user guarantee handler.
     */
    error InvalidUserGuaranteesHandler();

    /**
     * @notice Attempt to register an invalid entrypoint.
     */
    error InvalidEntryPoint();

    /**
     * @notice Attempt to debit a user account with an invalid debits root.
     * @param expectedDebitsRoot The expected debits root.
     * @param calculatedDebitsRoot The calculated debits root.
     */
    error InvalidDebitsRoot(bytes32 expectedDebitsRoot, bytes32 calculatedDebitsRoot);

    /**
     * @notice Attempt to prove an attestation is executed in the execution chain without recording it.
     */
    error AttestationNotRecorded();

    /**
     * @notice Attempt to bridge an attestation which is already bridged.
     */
    error AttestationAlreadyBridged();

    /**
     * @notice Attempt to prove protocol guarantee without proving the same.
     * @param protocolGuarantees The address of the protocol guarantees.
     */
    error ProtocolGuaranteesNotProven(ISafenetGuarantee protocolGuarantees);

    /**
     * @notice Attempt to prove user guarantee without proving the same.
     */
    error UserGuaranteeNotProven();

    /**
     * @notice Attempt to add an invalid message sender.
     */
    error InvalidMessageSender();

    /**
     * @notice Attempt to add an invalid message receiver.
     */
    error InvalidMessageReceiver();

    /**
     * @notice Attempt to send a message from an invalid sender (Entrypoint).
     */
    error InvalidSender(address from);

    /**
     * @notice Error indicating that the message data length is invalid.
     */
    error InvalidCrossChainMessageDataLength();

    /**
     * @notice Error indicating insufficient message fee.
     */
    error InsufficientMessageFee(uint256 messageFee);

    /**
     * @notice Error indicating that the update has already been scheduled.
     */
    error UpdateAlreadyScheduled();

    /* solhint-disable func-name-mixedcase */
    /**
     * @notice Gets the delay for the protocol guarantees & settlement channel update.
     */
    function DELAY() external view returns (uint256);
    /* solhint-enable func-name-mixedcase */

    /**
     * @notice Gets the address of the protocol guarantee.
     */
    function protocolGuarantees() external view returns (ISafenetGuarantee);

    /**
     * @notice Gets the address of the user guarantees handler.
     */
    function userGuaranteesHandler() external view returns (ISafenetUserGuaranteesHandler);

    /**
     * @notice Initializes the contract with the provided chain IDs, entry points and settlement channels.
     * @param _chainIds The chain IDs.
     * @param _entryPoints The entry points.
     * @param _settlementChannels The settlement channels.
     * @dev This function can only be called when entryPoint in home chain is not set (i.e. not updated by delay).
     *      This is used due to circular dependencies between contracts.
     */
    function initializer(
        uint256[] memory _chainIds,
        address[] memory _entryPoints,
        SettlementChannel[] memory _settlementChannels
    ) external;

    /**
     * @notice Schedules the update of the protocol guarantees.
     * @param newProtocolGuarantees The address of the new protocol guarantee.
     */
    function scheduleProtocolGuaranteesUpdate(address newProtocolGuarantees) external;

    /**
     * @notice Updates the protocol guarantee.
     * @dev You should call `scheduleProtocolGuaranteesUpdate(...)` before calling this function.
     *      This function can be called by anyone, but only after the delay has passed.
     */
    function finalizeProtocolGuaranteesUpdate() external;

    /**
     * @notice Schedules the update of the User Guarantees Handler.
     * @param newUserGuaranteesHandler The address of the new user guarantees handler.
     */
    function scheduleUserGuaranteesHandlerUpdate(address newUserGuaranteesHandler) external;

    /**
     * @notice Updates the user guarantees handler.
     * @dev You should call `scheduleUserGuaranteesHandlerUpdate(...)` before calling this function.
     *      This function can be called by anyone, but only after the delay has passed.
     */
    function finalizeUserGuaranteesHandlerUpdate() external;

    /**
     * @notice Schedules the update of the EntryPoint.
     * @param chainId The ID of the chain where the entrypoint is deployed.
     * @param entryPoint The address of the entrypoint.
     */
    function scheduleEntryPointUpdate(uint256 chainId, address entryPoint) external;

    /**
     * @notice Updates the entrypoint.
     * @param chainId The ID of the chain where the entrypoint is deployed.
     * @dev You should call `scheduleEntryPointUpdate(...)` before calling this function.
     *      This function can be called by anyone, but only after the delay has passed.
     */
    function finalizeEntryPointUpdate(uint256 chainId) external;

    /**
     * @notice Schedules the update of the settlement channel.
     * @param chainId The ID of the chain where the message has to be sent.
     * @param settlementChannel The trusted settlement channel.
     */
    function scheduleAddingSettlementChannelUpdate(
        uint256 chainId,
        SettlementChannel memory settlementChannel
    ) external;

    /**
     * @notice Adds a message sender for sending messages to settlement contracts in different chains.
     * @param chainId The ID of the chain where the message has to be sent.
     * @param settlementChannel The trusted settlement channel.
     * @dev You should call `scheduleAddingSettlementChannelUpdate(...)` before calling this function.
     *      This function can be called by anyone, but only after the delay has passed.
     */
    function finalizeSettlementChannelUpdate(uint256 chainId, SettlementChannel memory settlementChannel) external;

    /**
     * @notice Schedules the update of the message sender.
     * @param newMessageSender The address of the new message sender.
     */
    function scheduleMessageSenderUpdate(address newMessageSender) external;

    /**
     * @notice Updates the message sender.
     * @dev You should call `scheduleMessageSenderUpdate(...)` before calling this function.
     *      This function can be called by anyone, but only after the delay has passed.
     */
    function finalizeMessageSenderUpdate() external;

    /**
     * @notice Schedules the update of the message receiver.
     * @param newMessageReceiver The address of the new message receiver.
     */
    function scheduleMessageReceiverUpdate(address newMessageReceiver) external;

    /**
     * @notice Updates the message receiver.
     * @dev You should call `scheduleMessageReceiverUpdate(...)` before calling this function.
     *      This function can be called by anyone, but only after the delay has passed.
     */
    function finalizeMessageReceiverUpdate() external;

    /**
     * @notice Bridges the verification receipt to settlement chains.
     * @param attestation The partial attestation.
     */
    function bridgeVerificationReceipt(Attestation.V1 memory attestation) external payable;

    /**
     * @notice Returns whether or not an attestation has been executed in the execution chain.
     * @param attestationHash The hash of the attestation.
     * @return recorded Whether or not the attestation has been recorded.
     */
    function attestationRecorded(bytes32 attestationHash) external view returns (bool recorded);

    /**
     * @notice Returns whether or not an attestation has been bridged to the settlement chain.
     * @param attestationHash The hash of the attestation.
     * @return bridged Whether or not the attestation has been bridged.
     */
    function attestationBridged(bytes32 attestationHash) external view returns (bool bridged);
}
