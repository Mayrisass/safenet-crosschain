// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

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
    bytes32 public constant DOMAIN_SEPARATOR_TYPEHASH =
        0x47e79534a245952e8b16893a336b85a3d9ea9fa8c573f3d803afb92a79469218;

    /**
     * @dev keccak256(
     * "Settlement(bytes32 attestationHash,uint256 attestationTimestamp,uint256 debitIndex,Debit debit,address liquidityProvider)"
     * "Debit(uint256 chainId,address safe,address token,uint256 amount,address feeBeneficiary,uint256 feeAmount)"
     * ) = 0x9fd00f11eae5346c92e48f5fc80fbd99d8656d07a84d481f1a9f28cca795aafb
     */
    bytes32 public constant SETTLEMENT_TYPEHASH = 0x9fd00f11eae5346c92e48f5fc80fbd99d8656d07a84d481f1a9f28cca795aafb;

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
     * @dev Settlements are created from attestation data and are used to collect debits on the settlement chain.
     * @custom:member attestationHash The hash of the attestation.
     * @custom:member attestationTimestamp Timestamp of when the Safenet action executed.
     * @custom:member debitIndex The index of the debit in the attestation's debits array.
     * @custom:member debit The debit details for the Settlement.
     * @custom:member liquidityProvider The address fronting the funds for the Safenet action. This is the address that will be
     *                                  used to receive the funds from the safe on the settlement chain.
     */
    struct V1 {
        bytes32 attestationHash;
        uint256 attestationTimestamp;
        uint256 debitIndex;
        Attestation.Debit debit;
        address liquidityProvider;
    }

    /**
     * @notice The Settlement details (V1Header)
     * @dev Settlements are created from attestation data and are used to collect debits on the settlement chain.
     * @custom:member attestationHash The hash of the attestation.
     * @custom:member attestationTimestamp Timestamp of when the Safenet action executed.
     * @custom:member debitIndex The index of the debit in the attestation's debits array.
     * @custom:member debitRootHash The root hash of the debit.
     * @custom:member liquidityProvider The address fronting the funds for the Safenet action. This is the address that will be
     *                                  used to receive the funds from the safe on the settlement chain.
     */
    struct V1Header {
        bytes32 attestationHash;
        uint256 attestationTimestamp;
        uint256 debitIndex;
        bytes32 debitRootHash;
        address liquidityProvider;
    }

    /**
     * @notice Returns the domain separator, as defined in the EIP-712 standard.
     * @param chainId The chain ID of the chain.
     * @param settlementEngine The address of the settlement engine contract.
     * @return domainSeparator The domain separator hash.
     */
    function getDomainSeparator(
        uint256 chainId,
        address settlementEngine
    ) internal pure returns (bytes32 domainSeparator) {
        /* solhint-disable no-inline-assembly */
        // keccak256(abi.encode(DOMAIN_SEPARATOR_TYPEHASH, chainId, settlementEngine));
        assembly ("memory-safe") {
            // Create the hash data
            let data := mload(0x40)
            mstore(data, DOMAIN_SEPARATOR_TYPEHASH)
            mstore(add(data, 0x20), chainId)
            mstore(add(data, 0x40), settlementEngine)
            // Hash the packed data (0x60 = 96 bytes total)
            domainSeparator := keccak256(data, 0x60)
        }
        /* solhint-enable no-inline-assembly */
    }

    /**
     * @notice Returns the EIP712 hash of the packed data.
     * @param domainSeparator The domain separator hash.
     * @param toHash The data to be hashed.
     * @return hash The EIP712 hash of the packed data.
     */
    function eip712Hash(bytes32 domainSeparator, bytes32 toHash) internal pure returns (bytes32 hash) {
        /* solhint-disable no-inline-assembly */
        // keccak256(abi.encodePacked(bytes2(0x1901), domainSeparator, toHash))
        assembly ("memory-safe") {
            // Create the hash data
            let data := mload(0x40)
            // Store 0x1901 as 2 bytes at the start
            mstore(data, shl(240, 0x1901))
            mstore(add(data, 0x02), domainSeparator)
            mstore(add(data, 0x22), toHash)
            // Hash the packed data (0x42 = 66 bytes total: 2 + 32 + 32)
            hash := keccak256(data, 0x42)
        }
        /* solhint-enable no-inline-assembly */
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
        bytes32 hash;
        bytes32 debitHash = Attestation.hashDebit(settlement.debit);
        /* solhint-disable no-inline-assembly */
        assembly ("memory-safe") {
            // Create the hash data
            let data := mload(0x40)
            mstore(data, SETTLEMENT_TYPEHASH)
            mstore(add(data, 0x20), mload(settlement)) // attestationHash
            mstore(add(data, 0x40), mload(add(settlement, 0x20))) // attestationTimestamp
            mstore(add(data, 0x60), mload(add(settlement, 0x40))) // debitIndex
            mstore(add(data, 0x80), debitHash) // debitHash
            mstore(add(data, 0xa0), mload(add(settlement, 0x80))) // liquidityProvider
            hash := keccak256(data, 0xc0)
        }
        /* solhint-enable no-inline-assembly */
        return eip712Hash(domainSeparator, hash);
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
        bytes32 hash;
        /* solhint-disable no-inline-assembly */
        assembly ("memory-safe") {
            // Create the hash data
            let data := mload(0x40)
            mstore(data, SETTLEMENT_TYPEHASH)
            mstore(add(data, 0x20), mload(settlement)) // attestationHash
            mstore(add(data, 0x40), mload(add(settlement, 0x20))) // attestationTimestamp
            mstore(add(data, 0x60), mload(add(settlement, 0x40))) // debitIndex
            mstore(add(data, 0x80), mload(add(settlement, 0x60))) // debitRootHash
            mstore(add(data, 0xa0), mload(add(settlement, 0x80))) // liquidityProvider
            hash := keccak256(data, 0xc0)
        }
        /* solhint-enable no-inline-assembly */
        return eip712Hash(domainSeparator, hash);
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
                attestation.debits[debitIndex],
                attestation.liquidityProvider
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
                Attestation.hashDebit(attestation.debits[debitIndex]),
                attestation.liquidityProvider
            );
    }
}
