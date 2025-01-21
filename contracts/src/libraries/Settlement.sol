// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

import {Attestation} from "./Attestation.sol";

/**
 * @title Settlement Library
 * @notice A library defining settlement related data structures and utility methods.
 */
library Settlement {
    /**
     * @dev keccak256("EIP712Domain(uint256 chainId,address verifyingContract)")
     *      = 0x47e79534a245952e8b16893a336b85a3d9ea9fa8c573f3d803afb92a79469218
     */
    bytes32 constant DOMAIN_SEPARATOR_TYPEHASH = 0x47e79534a245952e8b16893a336b85a3d9ea9fa8c573f3d803afb92a79469218;

    /**
     * @dev keccak256(
     *    "Settlement(bytes32 attestationHash,uint256 attestationTimestamp,uint256 debitIndex,Debit debit)"
     *    "Debit(uint256 chainId,address safe,address token,uint256 amount,address feeBeneficiary,uint256 feeAmount)"
     * ) = 0x6dcf06c2c3e8e0aa7e373048d957fa1b0ed70f6002136e8b7833981863778caa
     */
    bytes32 constant SETTLEMENT_TYPEHASH = 0x6dcf06c2c3e8e0aa7e373048d957fa1b0ed70f6002136e8b7833981863778caa;

    /**
     * @notice The state of the settlement.
     * @custom:member INITIALIZED The settlement is initialized.
     * @custom:member CHALLENGED The settlement is challenged.
     * @custom:member INVALID The settlement is invalid.
     * @custom:member PROVEN The settlement is proven.
     * @custom:member EXECUTED The settlement is executed.
     */
    enum State {
        INITIALIZED,
        CHALLENGED,
        INVALID,
        PROVEN,
        EXECUTED
    }

    /**
     * @notice The Settlement details (V1)
     * @dev Settlements are created from attestation data and are used to collect debits on the debit chain.
     * @custom:member attestationHash The hash of the attestation.
     * @custom:member attestationTimestamp Timestamp of when the Safenet action executed.
     * @custom:member debitIndex The index of the debit in the attestation's debits array.
     * @custom:member debit The debit details for the Settlement.
     */
    struct V1 {
        bytes32 attestationHash;
        uint256 attestationTimestamp;
        uint256 debitIndex;
        Attestation.Debit debit;
    }

    /**
     * @notice The Settlement details (V1Header)
     * @dev Settlements are created from attestation data and are used to collect debits on the debit chain.
     * @custom:member attestationHash The hash of the attestation.
     * @custom:member attestationTimestamp Timestamp of when the Safenet action executed.
     * @custom:member debitIndex The index of the debit in the attestation's debits array.
     * @custom:member debitRootHash The root hash of the debit.
     */
    struct V1Header {
        bytes32 attestationHash;
        uint256 attestationTimestamp;
        uint256 debitIndex;
        bytes32 debitRootHash;
    }

    /**
     * @notice Returns the domain separator, as defined in the EIP-712 standard.
     * @param chainId The chain ID of the chain.
     * @param settlementEngine The address of the settlement engine contract.
     * @return bytes32 The domain separator hash.
     */
    function getDomainSeparator(uint256 chainId, address settlementEngine) internal pure returns (bytes32) {
        return keccak256(abi.encode(DOMAIN_SEPARATOR_TYPEHASH, chainId, settlementEngine));
    }

    /**
     * @notice Returns the settlement hash.
     * @param domainSeparator The domain separator hash.
     * @param settlement The settlement data.
     * @return The settlement hash.
     * @dev TODO: Iteration on the hash format is required.
     *      Also we could use assembly for better gas efficiency.
     */
    function getSettlementHash(bytes32 domainSeparator, V1 memory settlement) internal pure returns (bytes32) {
        bytes32 hash = keccak256(
            abi.encode(
                SETTLEMENT_TYPEHASH,
                settlement.attestationHash,
                settlement.attestationTimestamp,
                settlement.debitIndex,
                Attestation.hashDebit(settlement.debit)
            )
        );
        return keccak256(abi.encodePacked(bytes2(0x1901), domainSeparator, hash));
    }

    /**
     * @notice Returns the settlement hash from a V1Header.
     * @param domainSeparator The domain separator hash.
     * @param settlement The settlement data.
     * @return The settlement hash.
     * @dev TODO: Iteration on the hash format is required.
     *      Also we could use assembly for better gas efficiency.
     */
    function getSettlementHeaderHash(
        bytes32 domainSeparator,
        V1Header memory settlement
    ) internal pure returns (bytes32) {
        bytes32 hash = keccak256(
            abi.encode(
                SETTLEMENT_TYPEHASH,
                settlement.attestationHash,
                settlement.attestationTimestamp,
                settlement.debitIndex,
                settlement.debitRootHash
            )
        );
        return keccak256(abi.encodePacked(bytes2(0x1901), domainSeparator, hash));
    }

    /**
     * @notice Creates a Settlement.V1 struct from an attestation and debit index
     * @param homeChainDomainSeparator The Home Chaindomain separator hash for computing the attestation hash
     * @param attestation The attestation containing the debit information
     * @param debitIndex The index of the debit in the attestation's debits array
     * @return V1 A Settlement.V1 struct containing the settlement information
     */
    function getSettlementFromAttestation(
        bytes32 homeChainDomainSeparator,
        Attestation.V1 memory attestation,
        uint256 debitIndex
    ) internal pure returns (V1 memory) {
        return
            V1(
                Attestation.getAttestationHash(homeChainDomainSeparator, attestation),
                attestation.timestamp,
                debitIndex,
                attestation.debits[debitIndex]
            );
    }

    /**
     * @notice Creates a Settlement.V1Header struct from an attestation and debit index
     * @param homeChainDomainSeparator The Home Chaindomain separator hash for computing the attestation hash
     * @param attestation The attestation containing the debit information
     * @param debitIndex The index of the debit in the attestation's debits array
     * @return V1Header A Settlement.V1Header struct containing the settlement information
     */
    function getSettlementHeaderFromAttestation(
        bytes32 homeChainDomainSeparator,
        Attestation.V1 memory attestation,
        uint256 debitIndex
    ) internal pure returns (V1Header memory) {
        return
            V1Header(
                Attestation.getAttestationHash(homeChainDomainSeparator, attestation),
                attestation.timestamp,
                debitIndex,
                Attestation.hashDebit(attestation.debits[debitIndex])
            );
    }
}
