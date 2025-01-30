// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.28;

import {IERC165} from "@openzeppelin/contracts/interfaces/IERC165.sol";
import {ISafenetGuarantee} from "./ISafenetGuarantee.sol";
import {Attestation} from "../libraries/Attestation.sol";

/**
 * @title Safenet Protocol Guarantee Interface
 */
interface ISafenetProtocolGuarantees is IERC165, ISafenetGuarantee {
    /**
     * @notice The delay for scheduled fee updates.
     * @return delay The delay.
     */
    function delay() external view returns (uint256);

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
     * @notice Event emitted when the attestation handler is updated.
     * @param oldHandler The old attestation handler contract address.
     * @param newHandler The new attestation handler contract address.
     */
    event AttestationHandlerUpdated(address oldHandler, address newHandler);

    /**
     * @notice Event emitted when a protocol guarantee is proven.
     * @param attestationHash The hash of the attestation.
     */
    event ProtocolGuaranteeProven(bytes32 attestationHash);

    /**
     * @notice Attempt to prove a protocol guarantee without the attestation handler as the caller.
     * @param caller The caller of the function.
     */
    error OnlyAttestationHandler(address caller);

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
     * @notice Attempt to prove safe address in home, spend and debit chain with a mismatched safe address.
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
     * @notice Attempt to debit a user account with an invalid spend sum.
     * @param spendSum The spend sum.
     * @param debitSum The debit sum.
     */
    error InvalidSpendSum(uint256 spendSum, uint256 debitSum);

    /**
     * @notice Update the attestation handler contract.
     * @param newHandler The new attestation handler contract address.
     */
    function updateAttestationHandler(address newHandler) external;

    /**
     * @notice Schedule a fee update for a token on a chain on block.timestamp + delay.
     * @dev Only the owner can schedule a fee update.
     * @param chainId The chain ID.
     * @param token The token address.
     * @param feeConfig The fee configuration.
     */
    function scheduleFeeUpdate(uint256 chainId, address token, FeeConfig memory feeConfig) external;

    /**
     * @notice Finalize a fee update for a token on a chain.
     * @dev Can only be called after block.timestamp >= validAt and if the fee update has been scheduled.
     * @param chainId The chain ID.
     * @param token The token address.
     */
    function finalizeFeeUpdate(uint256 chainId, address token) external;
}
