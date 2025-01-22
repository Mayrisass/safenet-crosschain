// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.28;

import {ISafenetGuarantee} from "./interfaces/ISafenetGuarantee.sol";
import {ISafenetProtocolGuarantees} from "./interfaces/ISafenetProtocolGuarantees.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Attestation} from "./libraries/Attestation.sol";
import {ISafenetAttestationHandler} from "./interfaces/ISafenetAttestationHandler.sol";

/**
 * @title Safenet Protocol Guarantee
 * @notice An on-chain registry of verifiable Safenet protocol guarantees.
 */
contract SafenetProtocolGuarantees is ISafenetProtocolGuarantees, Ownable {
    /**
     * @notice The base value for ratio calculations.
     */
    uint256 public constant BASE = 1e18;

    /**
     * @notice The attestation handler contract.
     */
    address public attestationHandler;

    /**
     * @notice Mapping of protocol guarantees that have been proven.
     */
    mapping(bytes32 attestationHash => bool proven) public protocolGuarantees;

    /**
     * @notice Mapping of fee configurations for tokens on chains.
     */
    mapping(uint256 chainId => mapping(address token => FeeConfig)) public fees;

    /**
     * @param DAO The address of the DAO that can configure the protocol guarantees.
     */
    constructor(address DAO) Ownable(DAO) {}

    /**
     * @notice Ensure that the caller is the attestation handler.
     */
    modifier onlyAttestationHandler() {
        require(msg.sender == attestationHandler, OnlyAttestationHandler(msg.sender));
        _;
    }

    /**
     * @inheritdoc ISafenetProtocolGuarantees
     */
    function updateAttestationHandler(address newAttestationHandler) external onlyOwner {
        address oldAttestationHandler = attestationHandler;
        attestationHandler = newAttestationHandler;
        emit AttestationHandlerUpdated(oldAttestationHandler, newAttestationHandler);
    }

    /**
     * @inheritdoc ISafenetProtocolGuarantees
     */
    function setFee(uint256 chainId, address token, FeeConfig memory feeConfig) external onlyOwner {
        fees[chainId][token] = feeConfig;
        emit FeeSet(chainId, token, feeConfig);
    }

    /**
     * @inheritdoc ISafenetGuarantee
     */
    function prove(
        Attestation.Handle memory attestationHandle,
        bytes calldata data
    ) external override onlyAttestationHandler {
        require(!protocolGuarantees[attestationHandle.attestationHash], AttestationAlreadyProven());

        // Decode the data to get the spends and debits struct array.
        // `data` does not contain the Record struct array as it is not required for the proof.
        (
            Attestation.AttestationHeader memory attestation,
            Attestation.Spend[] memory spends,
            Attestation.Debit[] memory debits
        ) = abi.decode(data, (Attestation.AttestationHeader, Attestation.Spend[], Attestation.Debit[]));

        // Check if the attestation hash is recorded in the attestation handler.
        // This is the proof from the entrypoint in the spend chain relayed to the attestation handler in the home chain.
        require(
            ISafenetAttestationHandler(msg.sender).attestationRecorded(attestationHandle.attestationHash),
            AttestationNotFound()
        );

        // Check if the spends & debits struct array is included in the attestation
        bytes32 calculatedSpendsRoot = Attestation.hashSpends(spends);
        bytes32 calculatedDebitsRoot = Attestation.hashDebits(debits);
        bytes32 calculatedAttestationHash = Attestation.getAttestationHeaderHash(attestation);
        require(attestation.spendsRoot == calculatedSpendsRoot, InvalidSpendsRoot(calculatedSpendsRoot));
        require(attestation.debitsRoot == calculatedDebitsRoot, InvalidDebitsRoot(calculatedDebitsRoot));
        require(
            attestationHandle.attestationHash == calculatedAttestationHash,
            InvalidAttestationHash(calculatedAttestationHash)
        );

        // Check if safe address is same in spend chain and home chain
        require(
            attestationHandle.safe == attestation.safe,
            SafeAddressMismatch(attestationHandle.safe, attestation.safe)
        );

        uint256 debitSum;
        uint256 spendSum;

        for (uint256 i = 0; i < debits.length; i++) {
            // Check if safe address is same in spend chain and home chain
            require(debits[i].safe == attestation.safe, SafeAddressMismatch(debits[i].safe, attestation.safe));

            // Check if fee is correct
            FeeConfig memory f = fees[debits[i].chainId][debits[i].token];
            uint256 calculatedFee = f.flat + (debits[i].amount * f.ratio) / BASE;
            require(debits[i].feeAmount == calculatedFee, InvalidDebitFee(debits[i].feeAmount, calculatedFee));

            // Check if the fee beneficiary is correct
            require(
                debits[i].feeBeneficiary == f.beneficiary,
                InvalidDebitFeeBeneficiary(debits[i].feeBeneficiary, f.beneficiary)
            );

            // To check if the sum of debits is correct (MVP: We assume all the debits are in same token.)
            debitSum += debits[i].amount;
        }

        for (uint256 i = 0; i < spends.length; i++) {
            // To check if the sum of spends is correct
            spendSum += spends[i].amount;
        }

        // Check if the sum of spends is equal to the sum of debits
        require(spendSum == debitSum, InvalidSpendSum(spendSum, debitSum));

        protocolGuarantees[attestationHandle.attestationHash] = true;
        emit ProtocolGuaranteeProven(attestationHandle.attestationHash);
    }

    /**
     * @inheritdoc ISafenetProtocolGuarantees
     */
    function isAttestationProvenNow(Attestation.Handle memory attestationHandle) external view returns (bool proven) {
        return protocolGuarantees[attestationHandle.attestationHash];
    }

    /**
     * @notice Check if the contract supports the interface.
     * @param interfaceId The interface ID.
     * @return Whether the contract supports the interface.
     */
    function supportsInterface(bytes4 interfaceId) public pure override returns (bool) {
        return interfaceId == type(ISafenetProtocolGuarantees).interfaceId;
    }
}
