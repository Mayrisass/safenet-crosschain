// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.26;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title Safenet Guarantee Engine
 * @notice An on-chain registry of verifiable Safenet guarantees. This contract lives on the Safenet home chain and is
 *         additionally responsible for keeping track of on-going verification flows and account configuration.
 */
contract SafenetGuaranteeEngine is Ownable {
    /**
     * @notice The delay in seconds for unregistering a guarantee.
     * @dev A deregistered guarantee cannot be used for verification, therefore, an unregistration delay is necessary in
     *      order to permit pending attestations that make use of the guarantee to be verified and settled on-chain.
     *      Note that registration of a new guarantee is immediate, as it does not affect pending attestations.
     */
    uint256 public delay;

    /**
     * @notice Mapping of registered Safenet guarantees to the timestamp up until the registration is valid.
     */
    mapping(address guarantee => uint256 registeredUntil) public guarantees;

    /**
     * @notice Event emitted when a Safenet guarantee is registered.
     * @param guarantee The address of the guarantee that was registered.
     */
    event GuaranteeRegistered(address guarantee);

    /**
     * @notice Event emitted when a Safenet guarantee is unregistered.
     * @param guarantee The address of the guarantee that was registered.
     * @param unregisteredFrom The timestamp after which the unregistration will take effect.
     */
    event GuaranteeUnregistered(address guarantee, uint256 unregisteredFrom);

    /**
     * @notice Attempt to operate on an unregistered guarantee.
     */
    error GuaranteeNotRegistered();

    /**
     * @param manager The manager for the Safenet guarantee engine. This is expected to be the Safe DAO.
     * @param delay_ The delay in seconds for unregistering of a guarantee.
     */
    constructor(address manager, uint256 delay_) Ownable(manager) {
        delay = delay_;
    }

    modifier onlyRegisteredGuarantee(address guarantee) {
        require(isGuaranteeRegistered(guarantee), GuaranteeNotRegistered());
        _;
    }

    /**
     * @notice Registers a Safenet guarantee.
     * @param guarantee The address of the Safenet guarantee to register.
     */
    function registerGuarantee(address guarantee) external onlyOwner {
        guarantees[guarantee] = type(uint256).max;
        emit GuaranteeRegistered(guarantee);
    }

    /**
     * @notice Unregisters a Safenet guarantee.
     * @param guarantee The address of the Safenet guarantee to unregister.
     */
    function unregisterGuarantee(address guarantee) external onlyOwner onlyRegisteredGuarantee(guarantee) {
        uint256 registeredUntil = block.timestamp + delay;
        guarantees[guarantee] = registeredUntil;
        emit GuaranteeUnregistered(guarantee, registeredUntil);
    }

    /**
     * @notice Returns whether or not a Safenet guarantee is registered.
     * @param guarantee The address of the Safenet guarantee to check.
     * @return registered Whether or not the guarantee is registered.
     */
    function isGuaranteeRegistered(address guarantee) public view returns (bool registered) {
        return guarantees[guarantee] > block.timestamp;
    }
}
