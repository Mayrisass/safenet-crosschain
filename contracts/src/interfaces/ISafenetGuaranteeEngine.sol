// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity ^0.8.20;

/**
 * @title Safenet Guarantee Engine
 * @notice An on-chain registry of verifiable Safenet guarantees. This contract lives on the Safenet home chain and is
 *         additionally responsible for keeping track of on-going verification flows and account configuration.
 */
interface ISafenetGuaranteeEngine {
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
     * @notice Event emitted when a Safenet guarantee is installed on an account.
     * @param account The address of the account.
     * @param guarantee The address of the guarantee that was installed.
     */
    event GuaranteeInstalled(address indexed account, address guarantee);

    /**
     * @notice Event emitted when a Safenet guarantee is uninstalled from an account.
     * @param account The address of the account.
     * @param guarantee The address of the guarantee that was uninstalled.
     */
    event GuaranteeUninstalled(address indexed account, address guarantee);

    /**
     * @notice Attempt to operate on an unregistered guarantee.
     */
    error GuaranteeNotRegistered();

    /**
     * @notice Attempt to use a guarantee that is not installed for an account.
     */
    error GuaranteeNotInstalled();

    /**
     * @notice Attempt to install a guarantee that was already installed.
     */
    error GuaranteeAlreadyInstalled();

    /**
     * @notice Gets the currently configured guarantee unregistration delay.
     */
    function delay() external view returns (uint256);

    /**
     * @notice Registers a Safenet guarantee.
     * @param guarantee The address of the Safenet guarantee to register.
     */
    function registerGuarantee(address guarantee) external;

    /**
     * @notice Unregisters a Safenet guarantee.
     * @param guarantee The address of the Safenet guarantee to unregister.
     */
    function unregisterGuarantee(address guarantee) external;

    /**
     * @notice Returns whether or not a Safenet guarantee is registered.
     * @param guarantee The address of the Safenet guarantee to check.
     * @return registered Whether or not the guarantee is registered.
     */
    function isGuaranteeRegistered(address guarantee) external view returns (bool registered);

    /**
     * @notice Installs a Safenet guarantee for the caller.
     * @param guarantee The address of the Safenet guarantee to install.
     */
    function installGuarantee(address guarantee) external;

    /**
     * @notice Uninstalls a Safenet guarantee for the caller.
     * @param guarantee The address of the Safenet guarantee to install.
     */
    function uninstallGuarantee(address guarantee) external;

    /**
     * @notice Returns whether or not a guarantee is installed.
     * @param account The address of the Safenet account.
     * @param guarantee The address of the Safenet guarantee to check.
     * @return installed Whether or not the guarantee is installed.
     */
    function isGuaranteeInstalled(address account, address guarantee) external view returns (bool installed);
}
