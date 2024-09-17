// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.26;

import {ISafe} from "./interfaces/ISafe.sol";

/**
 * @title SafeGuardSetup - A utility contract for setting up a Safe with guard.
 * @dev The Safe `setup` function accepts `to` and `data` parameters for a delegate call during initialization. This
 *      contract can be specified as the `to` with `data` ABI encoding the `setGuard` call so that a Safe is
 *      created with the specified guard.
 */
contract SafeGuardSetup {
    /**
     * @notice Enable the specified address as Safe guard.
     * @dev This call will only work if used from a Safe via delegatecall. It is intended to be used as part of the
     *      Safe `setup`, allowing Safes to be created with an initial guard address.
     * @param guard The address of the guard to be enabled.
     */
    function setGuard(address guard) external {
        ISafe(address(this)).setGuard(guard);
    }
}
