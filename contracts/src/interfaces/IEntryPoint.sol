// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

import {Enum} from "./ISafe.sol";
import {Attestation} from "../libraries/Attestation.sol";

/**
 * @title EntryPoint Interface
 * @notice An Entrypoint contract interface to interact with the Safe contract in the Safenet ecosystem.
 * @dev A processor always interacts with the Safe contracts through this entry point contract.
 *      The entry point contract is responsible for executing the Safe transactions and initiating recording the data
 *      using a Recorder contract.
 *      The entry point contract also bridges the attestation to the guarantee engine in home chain.
 */
interface IEntryPoint {
    /**
     * @notice Information about the Liquidity Provider.
     * @custom:member provider The address of the liquidity provider.
     * @custom:member authorization The authorization data proving the liquidity usage from LP.
     */
    struct Liquidity {
        address provider;
        bytes authorization;
    }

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
     * @notice Event emitted when a Safenet action is executed.
     * @param safe The address of the Safe Contract.
     * @param safeTxHash The hash of the Safe Transaction.
     * @param spends The array of Spend information.
     * @param debits The array of Debit information.
     * @param liquidity The Liquidity information.
     */
    event SafenetActionExecuted(
        address indexed safe,
        bytes32 indexed safeTxHash,
        Attestation.Spend[] spends,
        Attestation.Debit[] debits,
        Liquidity liquidity
    );

    /**
     * @notice Event emitted when an attestation is stored.
     * @param attestationHash The hash of the attestation.
     * @param attestation The attestation data.
     */
    event AttestedV1(bytes32 indexed attestationHash, Attestation.V1 attestation);

    /**
     * @notice Check authorization from the LP for the Safe transaction.
     * @param safeTxHash The hash of the Safe Transaction.
     * @param liquidity The Liquidity information.
     * @param spends The array of Spend information.
     */
    function authorizeLiquidity(
        bytes32 safeTxHash,
        Liquidity memory liquidity,
        Attestation.Spend[] memory spends
    ) external;

    /**
     * @notice Executes the action on the Safe contract.
     * @param safeTx The Safe address and transaction data.
     * @param spends The array of Spend information.
     * @param debits The array of Debit information.
     * @param records The array of Record information.
     * @param liquidity The Liquidity information.
     */
    function executeSafenetAction(
        SafeTx memory safeTx,
        Attestation.Spend[] memory spends,
        Attestation.Debit[] memory debits,
        Attestation.Record[] memory records,
        Liquidity memory liquidity
    ) external;

    /**
     * @notice Sends the attestation to the Home chain.
     * @param attestationHash The hash of the attestation.
     */
    function bridgeAttestation(bytes32 attestationHash) external;
}
