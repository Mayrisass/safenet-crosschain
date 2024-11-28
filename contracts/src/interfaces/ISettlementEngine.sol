// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity ^0.8.20;

import {Attestation} from "../libraries/Attestation.sol";

/**
 * @title SettlementEngine Interface
 * @notice A contract that defines the interface for the settlement engine.
 * @dev This contract is responsible for managing the Safenet settlement process.
 */
interface ISettlementEngine {
    /**
     * @notice Settlement Details
     * @custom:member attestationHash The hash of the attestation.
     * @custom:member attestationTimestamp The timestamp of the attestation.
     * @custom:member debitIndex The index of the debit from the debits array.
     * @custom:member debit The debit details.
     */
    struct Settlement {
        bytes32 attestationHash;
        uint256 attestationTimestamp;
        uint256 debitIndex;
        Attestation.Debit debit;
    }

    /**
     * @notice Initiates the settlement process.
     * @param settlement The settlement details.
     * @dev Once the Safenet action is executed in the spend chain, the amount spent can be debited in the debit chain
     *      after certain delay (or by verifying if need to be settled quickly). This process is initiated by the
     *      processor and the LP gets the debited amount after the delay is passed or verification is completed by
     *      calling the execute function. Once the settlement is initiated, a validator can check the settlement and
     *      challenge it if it is invalid until the delay period passes.
     */
    function init(Settlement memory settlement) external;

    /**
     * @notice Challenges the settlement process.
     * @param settlementHash The hash of the settlement.
     * @dev This function allows the validator to challenge the settlement process once the initiator initiates the
     *      settlement. The challenge can be done until the delay period passes. Once the challenge is initiated, the
     *      validator is required to provide a deposit for the same, and the processor is required to call the verify
     *      function to verify the challenge from home chain.
     */
    function challenge(bytes32 settlementHash) external;

    /**
     * @notice Executes the settlement process.
     * @param settlement The settlement details.
     * @dev This function allows the execution of the settlement to the LP.
     *      This is the final state if the settlement is valid and the LP is eligible for the settlement.
     *      This can be called by the processor either after the delay period passes or after the challenge is verified.
     */
    function execute(Settlement memory settlement) external;
}
