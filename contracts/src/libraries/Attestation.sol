// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

/**
 * @title Attestation Library
 * @notice A library defining attestation related data structures and utility methods.
 */
library Attestation {
    /**
     * @dev keccak256("EIP712Domain(uint256 chainId,address verifyingContract)")
     *      = 0x47e79534a245952e8b16893a336b85a3d9ea9fa8c573f3d803afb92a79469218
     */
    bytes32 constant DOMAIN_SEPARATOR_TYPEHASH = 0x47e79534a245952e8b16893a336b85a3d9ea9fa8c573f3d803afb92a79469218;

    /**
     * @dev keccak256("Spend(address token,uint256 amount)") =
     *          0x0ccbf941e10c27b17bec6be978cc34ae661be829854567f12977f4c35519bcb8
     */
    bytes32 constant SPEND_TYPEHASH = 0x0ccbf941e10c27b17bec6be978cc34ae661be829854567f12977f4c35519bcb8;

    /**
     * @dev keccak256(abi.encodePacked(
     *          "Debit(",
     *              "uint256 chainId,",
     *              "address safe,",
     *              "address token,",
     *              "uint256 amount,",
     *              "address feeBeneficiary,",
     *              "uint256 feeAmount",
     *          ")")) =
     *      0xa3dce4ff531584d5f74f2cdf9c1f5ec8f18c36e3d998666969b8861a11ee8a39
     */
    bytes32 constant DEBIT_TYPEHASH = 0xa3dce4ff531584d5f74f2cdf9c1f5ec8f18c36e3d998666969b8861a11ee8a39;

    /**
     * @dev keccak256("Record(uint8 kind,address recorder,bytes data)") =
     *      0x8aa7bc3afd6907e634ed89e49503d911fd4380bd994daf1b9f55e94e1e6d18ee
     */
    bytes32 constant RECORD_TYPEHASH = 0x8aa7bc3afd6907e634ed89e49503d911fd4380bd994daf1b9f55e94e1e6d18ee;

    /**
     * @dev keccak256(abi.encodePacked(
     *              "Attestation(",
     *                  "address entryPoint,",
     *                  "uint256 timestamp,",
     *                  "bytes32 safeTxHash,",
     *                  "Spend[] spends,",
     *                  "Debit[] debits,",
     *                  "Record[] records",
     *              ")",
     *              "Debit(",
     *                  "uint256 chainId,",
     *                  "address safe,",
     *                  "address token,",
     *                  "uint256 amount,",
     *                  "address feeBeneficiary,",
     *                  "uint256 feeAmount",
     *              ")",
     *              "Record(uint8 kind,address recorder,bytes data)Spend(address token,uint256 amount)")) =
     *          0x7c2eaa7ee758e4e10d5d906aaa01a557de14a18cebf996c76445c087ae07048b
     */
    bytes32 constant ATTESTATION_TYPEHASH = 0x7c2eaa7ee758e4e10d5d906aaa01a557de14a18cebf996c76445c087ae07048b;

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
     * @custom:member feeBeneficiary The address of the fee beneficiary.
     * @custom:member feeAmount The amount of the fee.
     */
    struct Debit {
        uint256 chainId;
        address safe;
        address token;
        uint256 amount;
        address feeBeneficiary;
        uint256 feeAmount;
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

    /**
     * @notice Returns the domain separator for the Home Chain contract, as defined in the EIP-712 standard.
     * @return bytes32 The domain separator hash.
     */
    function getDomainSeparator(uint256 homeChainId, address verifyingContract) internal pure returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_SEPARATOR_TYPEHASH, homeChainId, verifyingContract));
    }

    /**
     * @notice Returns the hash of the spends array.
     * @param spend The array of Spend information.
     * @return The hash of the spends array.
     */
    function hashSpends(Spend[] memory spend) internal pure returns (bytes32) {
        bytes32[] memory hashes = new bytes32[](spend.length);
        for (uint256 i = 0; i < spend.length; i++) {
            hashes[i] = keccak256(abi.encode(SPEND_TYPEHASH, spend[i].token, spend[i].amount));
        }
        return keccak256(abi.encodePacked(hashes));
    }

    /**
     * @notice Returns the hash of the debits array.
     * @param debit The array of Debit information.
     * @return The hash of the debits array.
     */
    function hashDebits(Debit[] memory debit) internal pure returns (bytes32) {
        bytes32[] memory hashes = new bytes32[](debit.length);
        for (uint256 i = 0; i < debit.length; i++) {
            hashes[i] = keccak256(
                abi.encode(
                    DEBIT_TYPEHASH,
                    debit[i].chainId,
                    debit[i].safe,
                    debit[i].token,
                    debit[i].amount,
                    debit[i].feeBeneficiary,
                    debit[i].feeAmount
                )
            );
        }
        return keccak256(abi.encodePacked(hashes));
    }

    /**
     * @notice Returns the hash of the records array.
     * @param record The array of Record information.
     * @return The hash of the records array.
     */
    function hashRecords(Record[] memory record) internal pure returns (bytes32) {
        bytes32[] memory hashes = new bytes32[](record.length);
        for (uint256 i = 0; i < record.length; i++) {
            hashes[i] = keccak256(
                abi.encode(RECORD_TYPEHASH, record[i].kind, record[i].recorder, keccak256(record[i].data))
            );
        }
        return keccak256(abi.encodePacked(hashes));
    }

    /**
     * @notice Returns the attestation hash for the Safenet Transaction.
     * @param attestation The attestation data.
     * @return The attestation hash.
     * @dev TODO: Iteration on the hash format is required.
     *      Also we could use assembly for better gas efficiency.
     */
    function getAttestationHash(bytes32 domainSeparator, V1 memory attestation) internal pure returns (bytes32) {
        bytes32 hash = keccak256(
            abi.encode(
                ATTESTATION_TYPEHASH,
                attestation.entryPoint,
                attestation.timestamp,
                attestation.safeTxHash,
                hashSpends(attestation.spends),
                hashDebits(attestation.debits),
                hashRecords(attestation.records)
            )
        );
        return keccak256(abi.encodePacked(bytes2(0x1901), domainSeparator, hash));
    }
}
