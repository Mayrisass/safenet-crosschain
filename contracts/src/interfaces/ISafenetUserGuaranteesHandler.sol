// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.28;

import {Attestation} from "../libraries/Attestation.sol";

/**
 * @title Safenet User Guarantee Handler
 * @notice An on-chain registry of verifiable Safenet user guarantees. This contract lives on the Safenet home chain and is
 *         additionally responsible for keeping track of on-going verification flows and account configuration.
 */
interface ISafenetUserGuaranteesHandler {
    /**
     * @notice Event emitted when a Safenet guarantee is registered.
     * @param guarantee The address of the guarantee that was registered.
     */
    event GuaranteeRegistered(address guarantee);

    /**
     * @notice Event emitted when a Safenet guarantee is unregistered.
     * @param guarantee The address of the guarantee that was unregistered.
     */
    event GuaranteeUnregistered(address guarantee);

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
     * @notice Event emitted when a Safenet guarantee was proven on-chain for an attestation.
     * @param attestationHandle The handle of the attestation that was proven.
     * @param guarantee The address of the guarantee that was proven.
     */
    event GuaranteeProven(Attestation.Handle indexed attestationHandle, address guarantee);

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
     * @notice Attempt to prove a guarantee that was already proven.
     */
    error GuaranteeAlreadyProven();

    /**
     * @notice Attempt to register a guarantee that does not support the ISafenetGuarantee ERC165 interface.
     */
    error GuaranteeDoesNotSupportInterface();

    /**
     * @notice Registers a Safenet guarantee.
     * @dev The guarantee will be registered immediately and can be installed by the user.
     *      We do not implement a delay for the registration, as it does not affect the attestations
     *      and guarantees are fully opt-in.
     * @param guarantee The address of the Safenet guarantee to register.
     */
    function registerGuarantee(address guarantee) external;

    /**
     * @notice Unregisters a Safenet guarantee.
     * @dev The guarantee will be unregistered immediately and cannot be installed by users anymore.
     *      If any pending attestations make use of the guarantee, they can still be proven until the user removes the
     *      guarantee from their configuration. We decided not to require the guarantee to be registered for proving, as it would
     *      open an attack vector where the owner could unregister a guarantee and prove an attestation that made use of it.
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
     * @dev This function will revert if the guarantee is not registered.
     * @param guarantee The address of the Safenet guarantee to install.
     */
    function installGuarantee(address guarantee) external;

    /**
     * @notice Uninstalls a Safenet guarantee for the caller.
     * @param guarantee The address of the Safenet guarantee to install.
     */
    function uninstallGuarantee(address guarantee) external;

    /**
     * @notice Prove a guarantee on-chain for an attestation.
     * @dev This function will revert if the guarantee is not installed for the account, or if the guarantee has already
     *      been proven for the attestation.
     *      We allow the guarantee to be proven even if it is not registered. If it is installed, then it means that at some
     *      point in the past it was registered. We don't want to run into the situation where the user has to execute
     *      a transaction on the home chain to uninstall a guarantee before transacting.
     * @param attestationHandle A handle to the attestation.
     * @param guarantee The address of the Safenet guarantee to install.
     * @param data Additional data to pass to the guarantee for the proof.
     */
    function proveGuarantee(
        Attestation.Handle calldata attestationHandle,
        address guarantee,
        bytes calldata data
    ) external;

    /**
     * @notice Returns whether or not a guarantee is installed.
     * @param account The address of the Safenet account.
     * @param guarantee The address of the Safenet guarantee to check.
     * @return installed Whether or not the guarantee is installed.
     */
    function isGuaranteeInstalled(address account, address guarantee) external view returns (bool installed);

    /**
     * @notice Returns whether or not a guarantee has been proven for a given attestation.
     * @param attestationHandle The handle to the attestation.
     * @param guarantee The address of the Safenet guarantee to check.
     * @return proven Whether or not the guarantee has been proven for the attestation.
     */
    function isGuaranteeProven(
        Attestation.Handle calldata attestationHandle,
        address guarantee
    ) external view returns (bool proven);

    /**
     * @notice Returns whether or not an attestation has been proven.
     * @dev An attestation is proven if it has been fully proven, and the user configuration has not changed since the
     *      attestation was recorded.
     *      NOTE: The attestation validity depends on the user's guarantees configuration. If the user changes their
     *      guarantees configuration, it will invalidate all attestations that were recorded before the change.
     *      It is assumed that the processor will settle all the pending attestations before allowing the user to change
     *      their guarantees configuration.
     * @param attestationHandle The handle to the attestation.
     * @return proven Whether or not the attestation has been proven.
     */
    function isAttestationProvenNow(Attestation.Handle calldata attestationHandle) external view returns (bool proven);
}
