// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.28;

import {IERC165} from "@openzeppelin/contracts/interfaces/IERC165.sol";
import {ISafenetGuarantee} from "./ISafenetGuarantee.sol";

/**
 * @title Safenet Protocol Guarantee Interface
 */
interface ISafenetProtocolGuarantees is IERC165, ISafenetGuarantee {
    /* solhint-disable func-name-mixedcase */
    /**
     * @notice The delay for scheduled fee updates.
     * @return delay The delay.
     */
    function DELAY() external view returns (uint256);
    /* solhint-enable func-name-mixedcase */

    /**
     * @notice Fee configuration for a token on a chain.
     * @custom:member beneficiary The address that receives the fee.
     * @custom:member flat The flat fee amount.
     * @custom:member ratio The ratio of the fee amount.
     */
    struct FeeConfig {
        address beneficiary;
        uint256 flat;
        uint256 ratio;
    }

    /**
     * @notice Scheduled fee configuration update for a token on a chain.
     * @custom:member newFeeConfig The new fee configuration.
     * @custom:member validAt The timestamp at which the fee update can be finalized. Inclusive.
     */
    struct ScheduledFeeConfigUpdate {
        FeeConfig newFeeConfig;
        uint256 validAt;
    }

    /**
     * @notice Scheduled cross-chain token address update.
     * @custom:member newTokenAddress The new token address.
     * @custom:member validAt The timestamp at which the token address update can be finalized. Inclusive.
     */
    struct ScheduledCrossChainTokenAddressUpdate {
        address newTokenAddress;
        uint256 validAt;
    }

    /**
     * @notice Event emitted when a fee configuration is set.
     * @param chainId The chain ID.
     * @param token The token address.
     * @param feeConfig The fee configuration.
     */
    event FeeSet(uint256 chainId, address token, FeeConfig feeConfig);

    /**
     * @notice Event emitted when a fee configuration is scheduled.
     * @param chainId The chain ID.
     * @param token The token address.
     * @param feeConfig The fee configuration.
     * @param validAt The timestamp at which the fee update can be finalized. Inclusive.
     */
    event FeeUpdateScheduled(uint256 chainId, address token, FeeConfig feeConfig, uint256 validAt);

    /**
     * @notice Event emitted when a cross chain token address is set.
     * @param chainId The chain ID.
     * @param token The token address.
     */
    event CrossChainTokenAddressSet(uint256 chainId, address token);

    /**
     * @notice Event emitted when a cross chain token address update is scheduled.
     * @param chainId The chain ID.
     * @param newTokenAddress The new token address.
     * @param validAt The timestamp at which the token address update can be finalized. Inclusive.
     */
    event CrossChainTokenAddressUpdateScheduled(uint256 chainId, address newTokenAddress, uint256 validAt);

    /**
     * @notice Event emitted when a protocol guarantee is proven.
     * @param attestationHash The hash of the attestation.
     */
    event ProtocolGuaranteesProven(bytes32 attestationHash);

    /**
     * @notice Error indicating that the parameter length passed in the function is invalid.
     */
    error InvalidParameterLength();

    /**
     * @notice Attempt to prove a protocol guarantee that has already been proven.
     */
    error AttestationAlreadyProven();

    /**
     * @notice Attempt to prove a protocol guarantee with an attestation that does not exist.
     */
    error AttestationNotFound();

    /**
     * @notice Attempt to schedule a fee update that has already been scheduled.
     */
    error FeeUpdateAlreadyScheduled();

    /**
     * @notice Attempt to finalize a fee update that has not been scheduled.
     */
    error FeeUpdateNotScheduled();

    /**
     * @notice Attempt to finalize a fee update that is not ready yet.
     * @param blockTimestamp The current block timestamp.
     * @param validAt The timestamp at which the fee update can be finalized. Inclusive.
     */
    error FeeUpdateNotReadyYet(uint256 blockTimestamp, uint256 validAt);

    /**
     * @notice Attempt to schedule a cross-chain token address update that has already been scheduled.
     */
    error CrossChainTokenAddressUpdateAlreadyScheduled();

    /**
     * @notice Attempt to finalize a cross-chain token address update that has not been scheduled.
     */
    error CrossChainTokenAddressUpdateNotScheduled();

    /**
     * @notice Attempt to finalize a cross-chain token address update that is not ready yet.
     * @param blockTimestamp The current block timestamp.
     * @param valid The timestamp at which the token address update can be finalized. Inclusive.
     */
    error CrossChainTokenAddressUpdateNotReadyYet(uint256 blockTimestamp, uint256 valid);

    /**
     * @notice Attempt to debit a user account with an invalid debits root.
     * @param calculatedDebitsRoot The wrong calculated debits root.
     */
    error InvalidDebitsRoot(bytes32 calculatedDebitsRoot);

    /**
     * @notice Attempt to prove a spend of a user account with an invalid spends root.
     * @param calculatedSpendsRoot The wrong calculated spends root.
     */
    error InvalidSpendsRoot(bytes32 calculatedSpendsRoot);

    /**
     * @notice Attempt to prove a protocol guarantee with an invalid attestation hash.
     * @param attestationHash The wrong attestation hash.
     */
    error InvalidAttestationHash(bytes32 attestationHash);

    /**
     * @notice Attempt to prove safe address in home, execution and settlement chain with a mismatched safe address.
     * @param safeA The mismatched safe address A.
     * @param safeB The mismatched safe address B.
     */
    error SafeAddressMismatch(address safeA, address safeB);

    /**
     * @notice Attempt to debit a user account with an invalid fee.
     * @param expectedFee The expected fee.
     * @param calculatedFee The calculated fee.
     */
    error InvalidDebitFee(uint256 expectedFee, uint256 calculatedFee);

    /**
     * @notice Attempt to debit a user account with an invalid fee beneficiary.
     * @param expectedBeneficiary The expected fee beneficiary.
     * @param providedBeneficiary The provided fee beneficiary.
     */
    error InvalidDebitFeeBeneficiary(address expectedBeneficiary, address providedBeneficiary);

    /**
     * @notice Attempt to provide a invalid token address for a particular chain ID.
     * @param expected The expected token address.
     * @param actual The actual token address.
     */
    error CrossChainTokenAddressMismatch(address expected, address actual);

    /**
     * @notice Attempt to debit a user account with an invalid spend sum.
     * @param spendSum The spend sum.
     * @param debitSum The debit sum.
     */
    error InvalidSpendSum(uint256 spendSum, uint256 debitSum);

    /**
     * @notice Schedule a fee update for a token on a chain on block.timestamp + delay.
     * @dev Only the owner can schedule a fee update.
     * @param chainId The chain ID.
     * @param token The token address.
     * @param feeConfig The fee configuration.
     */
    function scheduleFeeUpdate(uint256 chainId, address token, FeeConfig calldata feeConfig) external;

    /**
     * @notice Finalize a fee update for a token on a chain.
     * @dev Can only be called after block.timestamp >= validAt and if the fee update has been scheduled.
     * @param chainId The chain ID.
     * @param token The token address.
     */
    function finalizeFeeUpdate(uint256 chainId, address token) external;

    /**
     * @notice Schedule a cross-chain token address update on block.timestamp + delay.
     * @dev Only the owner can schedule a cross-chain token address update.
     * @param chainId The chain ID.
     * @param newTokenAddress The new token address.
     */
    function scheduleCrossChainTokenAddressUpdate(uint256 chainId, address newTokenAddress) external;

    /**
     * @notice Finalize a cross-chain token address update.
     * @dev Can only be called after block.timestamp >= validAt and if the token address update has been scheduled.
     * @param chainId The chain ID.
     */
    function finalizeCrossChainTokenAddressUpdate(uint256 chainId) external;
}
