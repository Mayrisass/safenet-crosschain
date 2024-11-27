// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.26;

import {Ownable} from "solady/src/auth/Ownable.sol";

/**
 * @title ProcessorManager
 * @notice Manages a list of processors
 */
abstract contract ProcessorManager is Ownable {
    /**
     * @notice Mapping to store approved processors to the time from when they are valid.
     */
    mapping(address => uint256) public processors;

    /**
     * @notice Event emitted when a processor is approved.
     */
    event ApproveProcessor(address indexed processor, uint256 validFrom);

    /**
     * @notice Event emitted when a processor is revoked.
     */
    event RevokeProcessor(address indexed processor);

    /**
     * @notice Error indicating that the processor is not valid.
     */
    error InvalidProcessor(address processor);

    /**
     * @notice Constructor
     * @param manager The address of the manager that can add and remove processors.
     */
    constructor(address manager) {
        _initializeOwner(manager);
    }

    function approveProcessor(address processor) external onlyOwner {
        processors[processor] = block.timestamp;
        emit ApproveProcessor(processor, block.timestamp);
    }

    function revokeProcessor(address processor) external onlyOwner {
        processors[processor] = 0;
        emit RevokeProcessor(processor);
    }

    function checkProcessor(address processor) public view {
        require(processors[processor] > 0, InvalidProcessor(processor));
    }
}
