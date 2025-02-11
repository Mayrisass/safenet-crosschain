// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

/**
 * @title Attestation Library
 * @notice A library defining attestation related data structures and utility methods.
 */
library Attestation {
    /**
     * @dev keccak256("EIP712Domain(uint256 chainId,address verifyingContract)")
     *      = 0x47e79534a245952e8b16893a336b85a3d9ea9fa8c573f3d803afb92a79469218
     */
    bytes32 public constant DOMAIN_SEPARATOR_TYPEHASH =
        0x47e79534a245952e8b16893a336b85a3d9ea9fa8c573f3d803afb92a79469218;

    /**
     * @dev keccak256("Spend(address token,uint256 amount)") =
     *          0x0ccbf941e10c27b17bec6be978cc34ae661be829854567f12977f4c35519bcb8
     */
    bytes32 public constant SPEND_TYPEHASH = 0x0ccbf941e10c27b17bec6be978cc34ae661be829854567f12977f4c35519bcb8;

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
    bytes32 public constant DEBIT_TYPEHASH = 0xa3dce4ff531584d5f74f2cdf9c1f5ec8f18c36e3d998666969b8861a11ee8a39;

    /**
     * @dev keccak256("Record(uint8 kind,address recorder,bytes data)") =
     *      0x8aa7bc3afd6907e634ed89e49503d911fd4380bd994daf1b9f55e94e1e6d18ee
     */
    bytes32 public constant RECORD_TYPEHASH = 0x8aa7bc3afd6907e634ed89e49503d911fd4380bd994daf1b9f55e94e1e6d18ee;

    /**
     * @dev keccak256(abi.encodePacked(
     *              "Attestation(",
     *                  "address entryPoint,",
     *                  "address safe,",
     *                  "uint256 timestamp,",
     *                  "bytes32 safeTxHash,",
     *                  "address liquidityProvider,",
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
     *          0x12d6c8d2fe1994a08591acd04d5144b3c4052c991a8b896663b851e99e95ad7c
     */
    bytes32 public constant ATTESTATION_TYPEHASH = 0x12d6c8d2fe1994a08591acd04d5144b3c4052c991a8b896663b851e99e95ad7c;

    /**
     * @notice The attestation details (V1)
     * @dev Attestations contain all information related to the execution of a Safenet action, and are used in validity
     *      proofs for Safenet settlements on the home chain.
     * @custom:member entryPoint The address of the entrypoint contract.
     * @custom:member safe The address of the Safe executing the Safenet action in execution chain.
     * @custom:member timestamp Timestamp of when the Safenet action executed.
     * @custom:member safeTxHash The hash of the Safe transaction.
     * @custom:member liquidityProvider The address fronting the funds for the Safenet action. This is the address that will be
     *                                  used to receive the funds from the safe on the settlement chain.
     * @custom:member spends The spending details for Safenet action in execution chain.
     * @custom:member debits The debit details for Safenet action in settlement chain(s).
     * @custom:member records The record details for Safenet action in execution chain.
     */
    struct V1 {
        address entryPoint;
        address safe;
        uint256 timestamp;
        bytes32 safeTxHash;
        address liquidityProvider;
        Spend[] spends;
        Debit[] debits;
        Record[] records;
    }

    /**
     * @notice An attestation header that can be used to prove a guarantee.
     * @custom:member domainSeparator The domain separator for computing attestation hashes.
     * @custom:member entryPoint The address of the entrypoint contract that produced the attestation.
     * @custom:member safe The address of the safe that executed the Safenet Action.
     * @custom:member timestamp The timestamp of the attestation.
     * @custom:member safeTxHash The hash of the safe transaction.
     * @custom:member liquidityProvider The address fronting the funds for the Safenet action. This is the address that will be
     *                                  used to receive the funds from the safe on the settlement chain.
     * @custom:member spendsRoot The root of the spends tree.
     * @custom:member debitsRoot The root of the debits tree.
     * @custom:member recordsRoot The root of the records tree.
     */
    struct AttestationHeader {
        bytes32 domainSeparator;
        address entryPoint;
        address safe;
        uint256 timestamp;
        bytes32 safeTxHash;
        address liquidityProvider;
        bytes32 spendsRoot;
        bytes32 debitsRoot;
        bytes32 recordsRoot;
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
     * @custom:member chainId The chain ID of the settlement chain.
     * @custom:member safe The address of the Safe in settlement chain.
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
     * @custom:variant DATA Record arbitrary data without calling a recorder.
     * @custom:variant PRE A pre-transaction record.
     * @custom:variant POST A post-transaction record.
     */
    enum RecordKind {
        DATA,
        PRE,
        POST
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
     * @notice A handle for an attestation on the home chain.
     * @dev It includes fields that are hashed in the attestation hash, because they might be useful when verifying
     *      the attestation (for example, when checking if a guarantee is installed on a Safe, for which the address
     *      of the Safe is required).
     * @custom:member attestationHash The hash of the attestation.
     * @custom:member safe The address of the Safe on the home chain.
     * @custom:member attestationTimestamp The timestamp of the attestation.
     */
    struct Handle {
        bytes32 attestationHash;
        address safe;
        uint256 attestationTimestamp;
    }

    /**
     * @notice Returns the domain separator for the Home Chain contract, as defined in the EIP-712 standard.
     * @param homeChainId The chain ID of the home chain.
     * @param attestationHandler The address of the attestation handler contract.
     * @return bytes32 The domain separator hash.
     */
    function getDomainSeparator(uint256 homeChainId, address attestationHandler) internal pure returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_SEPARATOR_TYPEHASH, homeChainId, attestationHandler));
    }

    /**
     * @notice Returns the hash of the spends array.
     * @param spends The array of Spend information.
     * @return The hash of the spends array.
     */
    function hashSpends(Spend[] memory spends) internal pure returns (bytes32) {
        bytes32[] memory hashes = new bytes32[](spends.length);
        for (uint256 i = 0; i < spends.length; i++) {
            hashes[i] = keccak256(abi.encode(SPEND_TYPEHASH, spends[i].token, spends[i].amount));
        }
        return keccak256(abi.encodePacked(hashes));
    }

    /**
     * @notice Returns the hash of the debit.
     * @param debit The debit information.
     * @return The hash of the debit.
     */
    function hashDebit(Attestation.Debit memory debit) internal pure returns (bytes32) {
        return
            keccak256(
                abi.encode(
                    Attestation.DEBIT_TYPEHASH,
                    debit.chainId,
                    debit.safe,
                    debit.token,
                    debit.amount,
                    debit.feeBeneficiary,
                    debit.feeAmount
                )
            );
    }

    /**
     * @notice Returns the hash of the debits array.
     * @param debits The array of Debit information.
     * @return The hash of the debits array.
     */
    function hashDebits(Debit[] memory debits) internal pure returns (bytes32) {
        bytes32[] memory hashes = new bytes32[](debits.length);
        for (uint256 i = 0; i < debits.length; i++) {
            hashes[i] = hashDebit(debits[i]);
        }
        return keccak256(abi.encodePacked(hashes));
    }

    /**
     * @notice Returns the hash of the records array.
     * @param records The array of Record information.
     * @return The hash of the records array.
     */
    function hashRecords(Record[] memory records) internal pure returns (bytes32) {
        bytes32[] memory hashes = new bytes32[](records.length);
        for (uint256 i = 0; i < records.length; i++) {
            hashes[i] = keccak256(
                abi.encode(RECORD_TYPEHASH, records[i].kind, records[i].recorder, keccak256(records[i].data))
            );
        }
        return keccak256(abi.encodePacked(hashes));
    }

    /**
     * @notice Returns the attestation hash for the Safenet Transaction.
     * @param domainSeparator The domain separator hash.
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
                attestation.safe,
                attestation.timestamp,
                attestation.safeTxHash,
                attestation.liquidityProvider,
                hashSpends(attestation.spends),
                hashDebits(attestation.debits),
                hashRecords(attestation.records)
            )
        );
        return keccak256(abi.encodePacked(bytes2(0x1901), domainSeparator, hash));
    }

    /**
     * @notice Returns the partial attestation hash.
     * @param attestation The partial attestation data.
     * @return The partial attestation hash.
     */
    function getAttestationHeaderHash(AttestationHeader memory attestation) internal pure returns (bytes32) {
        bytes32 hash = keccak256(
            abi.encode(
                ATTESTATION_TYPEHASH,
                attestation.entryPoint,
                attestation.safe,
                attestation.timestamp,
                attestation.safeTxHash,
                attestation.liquidityProvider,
                attestation.spendsRoot,
                attestation.debitsRoot,
                attestation.recordsRoot
            )
        );
        return keccak256(abi.encodePacked(bytes2(0x1901), attestation.domainSeparator, hash));
    }
}
