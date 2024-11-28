// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

/**
 * @title Recorder Interface
 * @notice A contract that records additional execution data for Safenet.
 * @dev The Recorder contract is responsible for recording data related to a Safenet action which can be used for
 *      settlement validity proofs.
 */
interface IRecorder {
    /**
     * @notice Records the data for Safenet.
     * @param data The data used for recording.
     * @return The recorded data.
     */
    function record(bytes memory data) external returns (bytes memory);
}
