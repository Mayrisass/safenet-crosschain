// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

import {Attestation} from "../libraries/Attestation.sol";
import {ISafenetProtocolGuarantees} from "./ISafenetProtocolGuarantees.sol";
import {ISafenetUserGuaranteesHandler} from "./ISafenetUserGuaranteesHandler.sol";

/**
 * @title Safenet Attestation Handler Interface
 * @notice Attestation handler for collecting recorded attestation from other Safenet supported chains.
 */
interface ISafenetAttestationHandler {
    /**
     * @notice Settlement channel for sending messages to settlement contracts in different chains.
     * @custom:member messageSender The address of the message sender in home chain.
     * @custom:member settlementContract The address of the settlement contract in debit chain.
     */
    struct SettlementChannel {
        address messageSender;
        address settlementContract;
    }

    /**
     * @notice Protocol Guarantees configuration for updating the protocol guarantees.
     * @custom:member protocolGuarantees The address of the new protocol guarantees.
     * @custom:member timestamp The timestamp after which the update can be executed.
     */
    struct ProtocolGuaranteesConfig {
        address protocolGuarantees;
        uint256 timestamp;
    }

    /**
     * @notice Event emitted when the protocol guarantee is updated.
     * @param protocolGuarantee The address of the new protocol guarantee.
     */
    event ProtocolGuaranteeUpdated(ISafenetProtocolGuarantees protocolGuarantee);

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
     * @notice Event emitted when a new message channel is trusted.
     * @param chainId The ID of the originating attestations.
     * @param entryPoint The address of the entry point of the originating attestations.
     * @param messageChannel The trusted message channel.
     */
    event MessageChannelTrusted(uint256 chainId, address entryPoint, address messageChannel);

    /**
     * @notice Event for a recorded attestation.
     * @param attestationHash The hash of the attestation.
     */
    event SafenetAttestationRecorded(bytes32 attestationHash);

    /**
     * @notice Event for the update of the protocol guarantee.
     * @param protocolGuarantee The address of the protocol guarantee.
     * @param timestamp The timestamp after which the update can be executed.
     */
    event ProtocolGuaranteeUpdateScheduled(address protocolGuarantee, uint256 timestamp);

    /**
     * @notice Event for the update of the settlement channel.
     * @param chainId The chain id of the chain for which the settlement channel is updated/added.
     * @param settlementChannel The settlement channel.
     * @param timestamp The timestamp after which the update can be executed.
     */
    event SettlementChannelUpdateScheduled(uint256 chainId, SettlementChannel settlementChannel, uint256 timestamp);

    /**
     * @notice Event for the update of the user guarantees handler.
     * @param userGuaranteesHandler The address of the user guarantees handler.
     * @param timestamp The timestamp after which the update can be executed.
     */
    event UserGuaranteesHandlerUpdateScheduled(address userGuaranteesHandler, uint256 timestamp);

    /**
     * @notice Received a message from an untrusted source.
     */
    error UntrustedMessage();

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
     * @notice Attempt to debit a user account with an invalid debits root.
     * @param expectedDebitsRoot The expected debits root.
     * @param calculatedDebitsRoot The calculated debits root.
     */
    error InvalidDebitsRoot(bytes32 expectedDebitsRoot, bytes32 calculatedDebitsRoot);

    /**
     * @notice Attempt to prove an attestation is executed in the spend chain without recording it.
     */
    error AttestationNotRecorded();

    /**
     * @notice Attempt to prove protocol guarantee without proving the same.
     * @param protocolGuarantee The address of the protocol guarantee.
     */
    error ProtocolGuaranteeNotProven(ISafenetProtocolGuarantees protocolGuarantee);

    /**
     * @notice Attempt to prove user guarantee without proving the same.
     */
    error UserGuaranteeNotProven();

    /**
     * @notice Gets the delay for the protocol guarantees & settlement channel update.
     */
    function delay() external view returns (uint256);

    /**
     * @notice Gets the address of the protocol guarantee.
     */
    function protocolGuarantees() external view returns (ISafenetProtocolGuarantees);

    /**
     * @notice Gets the address of the user guarantees handler.
     */
    function userGuaranteesHandler() external view returns (ISafenetUserGuaranteesHandler);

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
    function updateProtocolGuarantees() external;

    /**
     * @notice Schedules the update of the User Guarantees Handler.
     * @param newUserGuaranteesHandler The address of the new user guarantees handler.
     */
    function scheduleUserGuaranteesHandlerUpdate(address newUserGuaranteesHandler) external;

    /**
     * @notice Updates the user guarantees handler.
     * @param newUserGuaranteesHandler The address of the new user guarantees handler.
     * @dev You should call `scheduleUserGuaranteesHandlerUpdate(...)` before calling this function.
     *      This function can be called by anyone, but only after the delay has passed.
     */
    function updateUserGuaranteesHandler(address newUserGuaranteesHandler) external;

    /**
     * @notice Trusts a message channel for receiving recorded attestations from a specific entry point and chain.
     * @dev Note that only one channel can be trusted for a particular entry point and chain. In order to disable all
     *      messages for an entry point and chain, the message channel can be set to `address(0)`.
     * @param chainId The ID of the originating attestations.
     * @param entryPoint The address of the entry point of the originating attestations.
     * @param messageChannel The address of the message channel to trust.
     */
    function trustMessageChannel(uint256 chainId, address entryPoint, address messageChannel) external;

    /**
     * @notice Schedules the update of the settlement channel.
     * @param chainId The ID of the chain where the message has to be sent.
     * @param settlementChannel The trusted settlement channel.
     */
    function scheduleAddingSettlementChannel(uint256 chainId, SettlementChannel memory settlementChannel) external;

    /**
     * @notice Adds a message sender for sending messages to settlement contracts in different chains.
     * @param chainId The ID of the chain where the message has to be sent.
     * @param settlementChannel The trusted settlement channel.
     * @dev You should call `scheduleAddingSettlementChannel(...)` before calling this function.
     *      This function can be called by anyone, but only after the delay has passed.
     */
    function addSettlementChannel(uint256 chainId, SettlementChannel memory settlementChannel) external;

    /**
     * @notice Initiates proving in a protocol guarantee.
     * @param attestationHandle The attestation details.
     * @param data The data to prove. This contains the attestation header, spend and debit structs.
     */
    function proveProtocolGuarantee(Attestation.Handle memory attestationHandle, bytes calldata data) external;

    /**
     * @notice Bridges the verification receipt to debit chains.
     * @param attestation The partial attestation.
     */
    function bridgeVerificationReceipt(Attestation.V1 memory attestation) external;

    /**
     * @notice Returns whether or not an attestation has been executed in the spend chain.
     * @param attestationHash The hash of the attestation.
     * @return recorded Whether or not the attestation has been recorded.
     */
    function attestationRecorded(bytes32 attestationHash) external view returns (bool recorded);
}
