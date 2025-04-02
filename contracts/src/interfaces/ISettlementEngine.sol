// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.28;

import {Settlement} from "../libraries/Settlement.sol";

/**
 * @title Settlement Engine Interface
 * @notice A contract that defines the interface for the settlement engine.
 * @dev This contract is responsible for managing the Safenet settlement process.
 */
interface ISettlementEngine {
    /*´:°•.°+.*•´.*:˚.°*.˚•´.°:°•.°•.*•´.*:˚.°*.˚•´.°:°•.°+.*•´.*:*/
    /*                          EVENTS                            */
    /*.•°:°.´+˚.*°.˚:*.´•*.+°.•°:´*.´•*.•°.•°:°.´:•˚°.*°.˚:*.´+°.•*/

    /**
     * @notice Event emitted when a settlement is initiated.
     * @param settlementHash The hash of the settlement.
     */
    event SettlementInitiated(bytes32 settlementHash);

    /**
     * @notice Event emitted when a settlement is executed.
     * @param settlementHash The hash of the settlement.
     */
    event SettlementExecuted(bytes32 settlementHash);

    /**
     * @notice Event emitted when a settlement is challenged.
     * @param settlementHash The hash of the settlement.
     * @param challenger The address of the challenger.
     */
    event SettlementChallenged(bytes32 settlementHash, address challenger);

    /**
     * @notice Event emitted when a settlement is proven.
     * @param settlementHash The hash of the settlement.
     */
    event SettlementProven(bytes32 settlementHash);

    /**
     * @notice Event emitted when a settlement is invalidated.
     * @param settlementHash The hash of the settlement.
     */
    event SettlementInvalidated(bytes32 settlementHash);

    /*´:°•.°+.*•´.*:˚.°*.˚•´.°:°•.°•.*•´.*:˚.°*.˚•´.°:°•.°+.*•´.*:*/
    /*                          ERRORS                            */
    /*.•°:°.´+˚.*°.˚:*.´•*.+°.•°:´*.´•*.•°.•°:°.´:•˚°.*°.˚:*.´+°.•*/

    /**
     * @notice Error indicating that the collateral fee basis point is invalid.
     */
    error InvalidCollateralFeeBasisPoint();

    /**
     * @notice Error indicating that the collateral fee beneficiary is invalid.
     */
    error InvalidCollateralFeeBeneficiary();

    /**
     * @notice Error indicating that the attestation timestamp is invalid.
     */
    error InvalidAttestationTimestamp();

    /**
     * @notice Error indicating that the collateral is invalid.
     */
    error InvalidCollateral();

    /**
     * @notice Error indicating that the state is invalid for challenge.
     */
    error InvalidStateForChallenge();

    /**
     * @notice Error indicating that the state is invalid for challenge finish.
     */
    error InvalidStateForChallengeFinish();

    /**
     * @notice Error indicating that the settlement amount transfer failed.
     */
    error SettlementAmountTransferFailed();

    /**
     * @notice Error indicating that the fee collection failed.
     */
    error FeeCollectionFailed();

    /**
     * @notice Error indicating that the settlement has already been finalized.
     */
    error SettlementAlreadyFinalized();

    /**
     * @notice Error indicating that the settlement has already been initialized.
     */
    error SettlementAlreadyInitialized();

    /**
     * @notice Error indicating that the execution period is invalid.
     */
    error InvalidExecutionPeriod();

    /**
     * @notice Error indicating that the state is invalid for execution.
     */
    error InvalidStateForExecution();

    /**
     * @notice Error indicating that the collateral return failed.
     */
    error CollateralReturnFailed();

    /**
     * @notice Error indicating that the sender is invalid.
     * @param from The address of the sender.
     */
    error InvalidSender(address from);

    /**
     * @notice Error indicating that the proof period is invalid.
     */
    error InvalidProofPeriod();

    /**
     * @notice Error indicating that the state is invalid for proof.
     */
    error InvalidStateForProof();

    /**
     * @notice Error indicating that the cross chain message source chain ID is invalid.
     */
    error InvalidSourceChainIdForCrossChainMessage();

    /**
     * @notice Error indicating that the message data length is invalid.
     */
    error InvalidCrossChainMessageDataLength();

    /*´:°•.°+.*•´.*:˚.°*.˚•´.°:°•.°•.*•´.*:˚.°*.˚•´.°:°•.°+.*•´.*:*/
    /*                          FUNCTIONS                         */
    /*.•°:°.´+˚.*°.˚:*.´•*.+°.•°:´*.´•*.•°.•°:°.´:•˚°.*°.˚:*.´+°.•*/

    /**
     * @notice Initiates the settlement process.
     * @param settlement The settlement header.
     * @dev Once the Safenet action is executed in the execution chain, the amount spent can be debited in the settlement chain
     *      after the challenge period passes (or by verifying if need to be settled quickly). This process is initiated by the
     *      processor with a collateral and the settlement recipient gets the debited amount after the challenge period passes
     *      or verification is completed by calling the execute function. Once the settlement is initiated, a validator can
     *      check the settlement and challenge it if it is invalid until the challenge period passes.
     *      Changes the status of the settlement to INITIATED.
     */
    function init(Settlement.V1Header calldata settlement) external payable;

    /**
     * @notice Challenges the settlement process.
     * @param settlementHash The hash of the settlement.
     * @dev This function allows the validator to challenge the settlement process once the initiator initiates the
     *      settlement. The challenge can be initialized until the challenge period passes. When the challenge is initiated, the
     *      validator is required to provide a collateral, and the processor is required to call the verify
     *      function to verify the settlement from home chain.
     *      Changes the status of the settlement to CHALLENGED.
     */
    function challenge(bytes32 settlementHash) external payable;

    /**
     * @notice Executes the settlement process.
     * @param settlement The settlement details.
     * @dev This function allows the execution of the settlement to the settlement recipient.
     *      This is the final state if the settlement is valid and the settlement recipient is eligible for the settlement.
     *      This can be called by the processor either after the challenge period passes or after the settlement is proven.
     *      Changes the status of the settlement to EXECUTED.
     */
    function execute(Settlement.V1 calldata settlement) external;

    /**
     * @notice Finishes the challenge process and returns the collateral to the challenger.
     * @param settlementHash The hash of the settlement.
     * @dev This function allows the validator to finish the challenge process if the processor failed to verify the settlement.
     *      Changes the status of the settlement to INVALIDATED.
     */
    function finishChallenge(bytes32 settlementHash) external;
}
