// SPDX-License-Identifier: LGPL-3.0-only
/* solhint-disable one-contract-per-file */
pragma solidity >=0.7.0 <0.9.0;

import {SafeStorage} from "@safe-global/safe-contracts/contracts/libraries/SafeStorage.sol";
import {ISafe} from "../interfaces/ISafe.sol";

/**
 * @title SafenetSetup - A utility contract for setting up a Safe to be used with Safenet.
 * @dev The Safe `setup` function accepts `to` and `data` parameters for a delegate call during initialization. This
 *      contract can be specified as the `to` with `data` ABI encoding the `optin` call so that a Safe is
 *      created with an initial configuration for Safenet including a module (SettlementEngine) and a guard (SafenetGuard).
 */
contract SafenetSetup is SafeStorage {
    /**
     * @dev Address of the contract.
     *      This is used to ensure that the contract is only ever `DELEGATECALL`-ed.
     */
    address private immutable SELF;

    /**
     * @notice Initializes a new {SafeToL2Setup} instance.
     */
    constructor() {
        SELF = address(this);
    }

    /**
     * @notice Modifier ensure a function is only called via `DELEGATECALL`. Will revert otherwise.
     */
    modifier onlyDelegateCall() {
        require(address(this) != SELF, "SafenetSetup should only be called via delegatecall");
        _;
    }

    /**
     * @notice Optin a Safe to Safenet
     * @dev This call will only work if used from a Safe via delegatecall. It is intended to be used as part of the
     *      Safe `setup`, allowing Safes to be created with an initial configuration for Safenet including a module
     *      (SettlementEngine) and a guard (SafenetGuard).
     */
    function optIn() external onlyDelegateCall {
        uint256 chainId = block.chainid;

        (address settlementEngine, address safenetGuard) = getSafenetContracts(chainId);
        if (settlementEngine != address(0) && safenetGuard != address(0)) {
            // Install the SettlementEngine module if found
            ISafe(address(this)).enableModule(settlementEngine);
            // Install the SafenetGuard if found
            ISafe(address(this)).setGuard(safenetGuard);
        }
    }

    /**
     * @notice Returns the addresses of the SettlementEngine and SafenetGuard for the given chain ID
     * @dev this function returns (0x0, 0x0) if the chain is not supported
     * @param chainId The chain ID.
     * @return (settlementEngine, safenetGuard)
     */
    function getSafenetContracts(uint256 chainId) public pure returns (address, address) {
        // Ethereum mainnet
        if (chainId == 1)
            return (0x0000000000000000000000000000000000000000, 0x0000000000000000000000000000000000000000); // TODO changeme
        // Optimism
        if (chainId == 10)
            return (0x0000000000000000000000000000000000000000, 0x0000000000000000000000000000000000000000); // TODO changeme
        // Polygon
        if (chainId == 137)
            return (0x0000000000000000000000000000000000000000, 0x0000000000000000000000000000000000000000); // TODO changeme
        // Base
        if (chainId == 8453)
            return (0x0000000000000000000000000000000000000000, 0x0000000000000000000000000000000000000000); // TODO changeme
        // Arbitrum
        if (chainId == 42161)
            return (0x0000000000000000000000000000000000000000, 0x0000000000000000000000000000000000000000); // TODO changeme
        // Base Sepolia
        if (chainId == 84532)
            return (0x0000000000000000000000000000000000000000, 0x0000000000000000000000000000000000000000); // TODO changeme
        // Sepolia
        if (chainId == 11155111)
            return (0x0000000000000000000000000000000000000000, 0x0000000000000000000000000000000000000000); // TODO changeme
        // Hardhat
        if (chainId == 31337)
            return (0x41619Cb965574675e6fBbf97EDF2577D3089f472, 0xC4E75a07e6331F36906C8d10a1a09bacc45BF086); // TODO changeme

        return (address(0), address(0));
    }
}
