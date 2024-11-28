// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

/**
 * @title Attestation Library
 * @notice A library defining attestation related data structures and utility methods.
 */
library Attestation {
    /**
     * @notice The EIP712 domain separator.
     * @custom:member chainId The chain ID of the home chain.
     * @custom:member verifyingContract The address of the home chain guarantee engine.
     */
    struct EIP712Domain {
        uint256 chainId;
        address verifyingContract;
    }

    /**
     * @notice The attestation details (V1)
     * @dev Attestations contain all information related to the execution of a Safenet action, and are used in validity
     *      proofs for Safenet settlements on the home chain.
     * @custom:member entryPoint The address of the entry point contract.
     * @custom:member timestamp Timestamp of when the Safenet action executed.
     * @custom:member safeTxHash The hash of the Safe transaction.
     * @custom:member spends The spending details for Safenet action in spend chain.
     * @custom:member debits The debit details for Safenet action in debit chain(s).
     * @custom:member records The record details for Safenet action in spend chain.
     */
    struct V1 {
        address entryPoint;
        uint256 timestamp;
        bytes32 safeTxHash;
        Spend[] spends;
        Debit[] debits;
        Record[] records;
    }

    /**
     * @notice Information about the spending token and amount to be provided to Safe for Safenet action.
     * @custom:member token The address of the token.
     * @custom:member amount The amount of the token.
     */
    struct Spend {
        address token;
        uint256 amount;
    }

    /**
     * @notice Information about the debit.
     * @custom:member chainId The chain ID of the debit chain.
     * @custom:member safe The address of the Safe in debit chain.
     * @custom:member token The address of the token to be debited.
     * @custom:member amount The amount of the token to be debited.
     * @custom:member fee The fee details.
     */
    struct Debit {
        uint256 chainId;
        address safe;
        address token;
        uint256 amount;
        Fee fee;
    }

    /**
     * @notice Information about the fee for a particular debit.
     * @custom:member beneficiary The address of the fee beneficiary.
     * @custom:member amount The amount of the fee.
     */
    struct Fee {
        address beneficiary;
        uint256 amount;
    }

    /**
     * @notice Information about the record kind.
     * @custom:variant PRE A pre-transaction record.
     * @custom:variant POST A post-transaction record.
     * @custom:variant DATA Record arbitrary data without calling a recorder.
     */
    enum RecordKind {
        PRE,
        POST,
        DATA
    }

    /**
     * @notice Information about the record.
     * @custom:member kind The record kind.
     * @custom:member recorder The address of the recorder.
     * @custom:member data The data of the record.
     */
    struct Record {
        RecordKind kind;
        address recorder;
        bytes data;
    }
}
