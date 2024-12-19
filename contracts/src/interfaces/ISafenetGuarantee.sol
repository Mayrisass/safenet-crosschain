// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity ^0.8.20;

import {IERC165} from "@openzeppelin/contracts/interfaces/IERC165.sol";
import {Attestation} from "../libraries/Attestation.sol";

/**
 * @title Safenet Guarantee Interface
 * @notice Guarantee properties of Safenet actions on-chain.
 */
interface ISafenetGuarantee is IERC165 {
    /**
     * @notice Prove a guarantee on-chain for an attestation.
     *         Every Safenet guarantee must implement this function.
     * @dev The implementation must revert if the proof is invalid.
     * @param attestationHandle A handle to the attestation.
     * @param data Additional data required for the proof.
     */
    function prove(Attestation.Handle memory attestationHandle, bytes calldata data) external;
}
