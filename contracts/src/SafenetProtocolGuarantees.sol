// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.28;

import {ISafenetGuarantee} from "./interfaces/ISafenetGuarantee.sol";
import {ISafenetProtocolGuarantees} from "./interfaces/ISafenetProtocolGuarantees.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Attestation} from "./libraries/Attestation.sol";

/**
 * @title Safenet Protocol Guarantee
 * @notice An on-chain registry of verifiable Safenet protocol guarantees.
 */
contract SafenetProtocolGuarantees is ISafenetProtocolGuarantees, Ownable {
    /**
     * @inheritdoc ISafenetProtocolGuarantees
     */
    uint256 public immutable DELAY;

    /**
     * @notice The base value for ratio calculations.
     */
    uint256 public constant BASE = 1e18;

    /**
     * @notice Mapping of protocol guarantees that have been proven.
     */
    mapping(bytes32 attestationHash => bool proven) public provenAttestations;

    /**
     * @notice Mapping of fee configurations for tokens on chains.
     */
    mapping(uint256 chainId => mapping(address token => FeeConfig)) public fees;

    /**
     * @notice Mapping of scheduled fee updates for tokens on chains.
     */
    mapping(uint256 chainId => mapping(address token => ScheduledFeeConfigUpdate)) public scheduledFeeUpdates;

    /**
     * @notice Mapping of token address per chain.
     * @dev This assumes that only one particular token can be used with Safenet.
     *      And the token addresses are of equivalent value across all chains.
     */
    mapping(uint256 chainId => address token) public crossChainTokenAddresses;

    /**
     * @notice Mapping of scheduled cross-chain token address updates.
     */
    mapping(uint256 chainId => ScheduledCrossChainTokenAddressUpdate) public scheduledCrossChainTokenAddressUpdates;

    /**
     * @param _owner The address of the owner that can configure the protocol guarantees.
     * @param _delay The delay for scheduled fee updates.
     * @param chainIds The chain IDs.
     * @param tokenAddresses The token addresses.
     */
    constructor(
        address _owner,
        uint256 _delay,
        uint256[] memory chainIds,
        address[] memory tokenAddresses
    ) Ownable(_owner) {
        require(chainIds.length == tokenAddresses.length, InvalidParameterLength());
        for (uint256 i = 0; i < chainIds.length; i++) {
            crossChainTokenAddresses[chainIds[i]] = tokenAddresses[i];
        }
        DELAY = _delay;
    }

    /**
     * @inheritdoc ISafenetProtocolGuarantees
     */
    function scheduleFeeUpdate(uint256 chainId, address token, FeeConfig calldata feeConfig) external onlyOwner {
        require(scheduledFeeUpdates[chainId][token].validAt == 0, FeeUpdateAlreadyScheduled());
        uint256 validAt = block.timestamp + DELAY;
        scheduledFeeUpdates[chainId][token] = ScheduledFeeConfigUpdate({newFeeConfig: feeConfig, validAt: validAt});
        emit FeeUpdateScheduled(chainId, token, feeConfig, validAt);
    }

    /**
     * @inheritdoc ISafenetProtocolGuarantees
     */
    function finalizeFeeUpdate(uint256 chainId, address token) external {
        ScheduledFeeConfigUpdate memory config = scheduledFeeUpdates[chainId][token];

        require(config.validAt != 0, FeeUpdateNotScheduled());
        require(config.validAt <= block.timestamp, FeeUpdateNotReadyYet(block.timestamp, config.validAt));

        fees[chainId][token] = config.newFeeConfig;

        delete scheduledFeeUpdates[chainId][token];

        emit FeeSet(chainId, token, config.newFeeConfig);
    }

    /**
     * @inheritdoc ISafenetProtocolGuarantees
     */
    function scheduleCrossChainTokenAddressUpdate(uint256 chainId, address newTokenAddress) external onlyOwner {
        require(
            scheduledCrossChainTokenAddressUpdates[chainId].validAt == 0,
            CrossChainTokenAddressUpdateAlreadyScheduled()
        );
        uint256 validAt = block.timestamp + DELAY;
        scheduledCrossChainTokenAddressUpdates[chainId] = ScheduledCrossChainTokenAddressUpdate({
            newTokenAddress: newTokenAddress,
            validAt: validAt
        });
        emit CrossChainTokenAddressUpdateScheduled(chainId, newTokenAddress, validAt);
    }

    /**
     * @inheritdoc ISafenetProtocolGuarantees
     */
    function finalizeCrossChainTokenAddressUpdate(uint256 chainId) external {
        ScheduledCrossChainTokenAddressUpdate memory config = scheduledCrossChainTokenAddressUpdates[chainId];

        require(config.validAt != 0, CrossChainTokenAddressUpdateNotScheduled());
        require(
            config.validAt <= block.timestamp,
            CrossChainTokenAddressUpdateNotReadyYet(block.timestamp, config.validAt)
        );

        crossChainTokenAddresses[chainId] = config.newTokenAddress;

        delete scheduledCrossChainTokenAddressUpdates[chainId];

        emit CrossChainTokenAddressSet(chainId, config.newTokenAddress);
    }

    /**
     * @inheritdoc ISafenetGuarantee
     */
    function prove(Attestation.Handle memory attestationHandle, bytes calldata data) external override {
        require(!provenAttestations[attestationHandle.attestationHash], AttestationAlreadyProven());

        // Decode the data to get the spends and debits struct array.
        // `data` does not contain the Record struct array as it is not required for the proof.
        (
            Attestation.AttestationHeader memory attestation,
            Attestation.Spend[] memory spends,
            Attestation.Debit[] memory debits
        ) = abi.decode(data, (Attestation.AttestationHeader, Attestation.Spend[], Attestation.Debit[]));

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

        // Check if safe address is same in execution chain and home chain
        require(
            attestationHandle.safe == attestation.safe,
            SafeAddressMismatch(attestationHandle.safe, attestation.safe)
        );

        uint256 debitSum;
        uint256 spendSum;

        for (uint256 i = 0; i < debits.length; i++) {
            // Check if safe address is same in execution chain and home chain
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

            // Check if the token address is valid
            require(
                crossChainTokenAddresses[debits[i].chainId] == debits[i].token,
                CrossChainTokenAddressMismatch(crossChainTokenAddresses[debits[i].chainId], debits[i].token)
            );

            // To check if the sum of debits is correct (MVP: We assume all the debits are in same token.)
            debitSum += debits[i].amount;
        }

        for (uint256 i = 0; i < spends.length; i++) {
            // Check if the token address is valid
            require(
                crossChainTokenAddresses[attestation.chainId] == spends[i].token,
                CrossChainTokenAddressMismatch(crossChainTokenAddresses[attestation.chainId], spends[i].token)
            );

            // To check if the sum of spends is correct
            spendSum += spends[i].amount;
        }

        // Check if the sum of spends is equal to the sum of debits
        require(spendSum == debitSum, InvalidSpendSum(spendSum, debitSum));

        provenAttestations[attestationHandle.attestationHash] = true;
        emit ProtocolGuaranteesProven(attestationHandle.attestationHash);
    }

    /**
     * @inheritdoc ISafenetGuarantee
     */
    function isAttestationProvenNow(Attestation.Handle memory attestationHandle) external view returns (bool proven) {
        return provenAttestations[attestationHandle.attestationHash];
    }

    /**
     * @notice Check if the contract supports the interface.
     * @param interfaceId The interface ID.
     * @return Whether the contract supports the interface.
     */
    function supportsInterface(bytes4 interfaceId) public pure override returns (bool) {
        return interfaceId == type(ISafenetGuarantee).interfaceId;
    }
}
