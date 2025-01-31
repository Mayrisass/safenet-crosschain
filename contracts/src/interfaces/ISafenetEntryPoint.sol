// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

import {Enum} from "./ISafe.sol";
import {Attestation} from "../libraries/Attestation.sol";

/**
 * @title Safenet Entry Point Interface
 * @notice An entry point contract for executing Safenet actions.
 * @dev A processor always interacts with the Safe contracts through this entry point contract. The entry point contract
 *      is responsible for executing the Safe transactions and initiating recording the data using a Recorder contract.
 *      The entry point contract also bridges the attestation to the guarantee engine in home chain.
 */
interface ISafenetEntryPoint {
    /**
     * @notice Parameters for executing a Safe transaction.
     * @custom:member safe The address of the Safe.
     * @custom:member to The address to which the transaction is intended.
     * @custom:member value The value of the transaction in Wei.
     * @custom:member data The transaction data.
     * @custom:member operation The type of operation of the transaction.
     * @custom:member safeTxGas Gas used for the transaction.
     * @custom:member baseGas The base gas for the transaction.
     * @custom:member gasPrice The price of gas in Wei for the transaction.
     * @custom:member gasToken The token used to pay for gas.
     * @custom:member refundReceiver The address which should receive the refund.
     * @custom:member signatures The signature bytes of the transaction.
     */
    struct SafeTx {
        address safe;
        address to;
        uint256 value;
        bytes data;
        Enum.Operation operation;
        uint256 safeTxGas;
        uint256 baseGas;
        uint256 gasPrice;
        address gasToken;
        address payable refundReceiver;
        bytes signatures;
    }

    /**
     * @notice Event emitted when an attestation to Safenet action was recorded.
     * @param attestationHash The hash of the attestation.
     * @param attestation The attestation data.
     */
    event SafenetAttestation(bytes32 indexed attestationHash, Attestation.V1 attestation);

    /**
     * @notice Error indicating that the relayer address is zero.
     */
    error InvalidRelayer();

    /**
     * @notice Error indicating that the attestation does not exist.
     */
    error AttestationNotFound();

    /**
     * @notice Error indicating that the underlying Safe transaction reverted.
     * @param safeTxHash The hash of the Safe transaction that reverted.
     */
    error SafeTransactionReverted(bytes32 safeTxHash);

    /**
     * @notice Error indicating that the attestation handler address on the home chain is zero.
     */
    error InvalidAttestationHandler();

    /**
     * @notice Error indicating invalid home chain ID.
     */
    error InvalidHomeChainId();

    /**
     * @notice Error indicating invalid message receiver.
     */
    error InvalidMessageReceiver();

    /**
     * @notice Error indicating invalid message sender.
     */
    error InvalidMessageSender();

    /**
     * @notice Error indicating insufficient message fee.
     */
    error InsufficientMessageFee(uint256 messageFee);

    /**
     * @notice Error indicating that the caller is not authorized to relay the Safenet action.
     * @param caller The address of the caller.
     */
    error UnauthorizedCaller(address caller);

    /**
     * @notice Executes a Safenet action.
     * @param safeTx The underlying Safe transaction for the Safenet action.
     * @param spends The funds spent in the Safenet action.
     * @param debits The debits that need to be settled after execution.
     * @param records Additional information to record; this allows on-chain data to be included in the attestation for
     *                settlement and attestation verification on the home chain.
     * @param liquidityProvider The address fronting the funds for the Safenet action. This is the address that will be
     *                          used to receive the funds from the safe on the debit chain.
     */
    function executeSafenetAction(
        SafeTx memory safeTx,
        Attestation.Spend[] memory spends,
        Attestation.Debit[] memory debits,
        Attestation.Record[] memory records,
        address liquidityProvider
    ) external;

    /**
     * @notice Sends the attestation to the home chain.
     * @param attestationHash The hash of the attestation to send.
     */
    function sendAttestation(bytes32 attestationHash) external payable;
}
