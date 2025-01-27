// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ISafenetGuarantee} from "./interfaces/ISafenetGuarantee.sol";
import {ISafenetUserGuaranteesHandler} from "./interfaces/ISafenetUserGuaranteesHandler.sol";
import {AddressSet} from "./libraries/AddressSet.sol";
import {Attestation} from "./libraries/Attestation.sol";

/**
 * @title Safenet User Guarantees Handler
 * @notice An on-chain registry of verifiable Safenet guarantees. This contract lives on the Safenet home chain and is
 *         additionally responsible for keeping track of on-going verification flows and account configuration.
 */
contract SafenetUserGuaranteesHandler is Ownable, ISafenetUserGuaranteesHandler {
    using AddressSet for AddressSet.Data;

    /**
     * @notice Safenet account configuration.
     * @custom:member lastModified The timestamp of the last modification to the account configuration.
     * @custom:member guarantees The set of guarantees installed on the account.
     */
    struct AccountConfiguration {
        uint256 lastModified;
        AddressSet.Data guarantees;
    }

    /**
     * @notice The guarantees that have been proven for an attestation.
     * @custom:member guarantees The set of that have been proven.
     */
    struct AttestationGuarantees {
        AddressSet.Data provenGuarantees;
    }

    /**
     * @notice The configuration for a guarantee registration.
     * @dev We need to implement two timestamps so we can register and unregister guarantees with a delay.
     *      The struct is packed into 256 bits to save gas on storage.
     *      uint128 can fit an astronomically large number—estimated at 13.8 billion years.
     *      Therefore, a uint128 can hold timestamps far beyond any practical application in terms of seconds or years
     * @custom:member registeredAfter The timestamp after which the guarantee is registered. Inclusive.
     * @custom:member registeredUntil The timestamp after which the guarantee is unregistered. Exclusive.
     */
    struct GuaranteeRegistrationConfig {
        uint128 registeredAfter;
        uint128 registeredUntil;
    }

    /**
     * @inheritdoc ISafenetUserGuaranteesHandler
     * @dev A deregistered guarantee cannot be used for verification, therefore, an unregistration delay is necessary in
     *      order to permit pending attestations that make use of the guarantee to be verified and settled on-chain.
     *      Note that registration of a new guarantee is immediate, as it does not affect pending attestations.
     */
    uint256 public delay;

    /**
     * @notice Mapping of registered Safenet guarantees to the timestamp up until the registration is valid.
     */
    mapping(address guarantee => GuaranteeRegistrationConfig) private _guarantees;

    /**
     * @notice Mapping of guarantee configuration per user.
     * @dev The timestamp of the last modified configuration is stored for each account. Modifying the configuration for
     *      an account invalidates any proofs for attestations on earlier timestamps.
     */
    mapping(address account => AccountConfiguration) private _accounts;

    /**
     * @notice Mapping of guarantees that have been proven for an attestation.
     */
    mapping(bytes32 attestationHash => mapping(address safe => mapping(uint256 attestationTimestamp => AttestationGuarantees)))
        private _proofs;

    /**
     * @param manager The manager for the Safenet guarantee engine. This is expected to be the Safe DAO.
     * @param delay_ The delay in seconds for unregistering of a guarantee.
     */
    constructor(address manager, uint256 delay_) Ownable(manager) {
        delay = delay_;
    }

    /**
     * @notice Ensure that a guarantee is registered.
     * @param guarantee The guarantee that must be registered.
     */
    modifier onlyRegisteredGuarantee(address guarantee) {
        require(isGuaranteeRegistered(guarantee), GuaranteeNotRegistered());
        _;
    }

    /**
     * @notice Ensure that a guarantee is installed.
     * @param guarantee The guarantee that must be registered.
     */
    modifier onlyInstalledGuarantee(address safe, address guarantee) {
        require(isGuaranteeInstalled(safe, guarantee), GuaranteeNotInstalled());
        _;
    }

    /**
     * @notice Ensure that a guarantee has not already been proven as part of a procedure.
     * @param attestationHandle A handle to the attestation being proven.
     * @param guarantee The guarantee to check for.
     */
    modifier onlyNotProvenGuarantee(Attestation.Handle memory attestationHandle, address guarantee) {
        require(!isGuaranteeProven(attestationHandle, guarantee), GuaranteeAlreadyProven());
        _;
    }

    /**
     * @inheritdoc ISafenetUserGuaranteesHandler
     */
    function registerGuarantee(address guarantee) external onlyOwner {
        if (!ISafenetGuarantee(guarantee).supportsInterface(type(ISafenetGuarantee).interfaceId)) {
            revert GuaranteeDoesNotSupportInterface();
        }

        uint128 registeredAfter = uint128(block.timestamp + delay);
        _guarantees[guarantee].registeredAfter = registeredAfter;
        _guarantees[guarantee].registeredUntil = uint128(type(uint128).max);
        emit GuaranteeRegistered(guarantee, registeredAfter);
    }

    /**
     * @inheritdoc ISafenetUserGuaranteesHandler
     */
    function unregisterGuarantee(address guarantee) external onlyOwner onlyRegisteredGuarantee(guarantee) {
        uint128 registeredUntil = uint128(block.timestamp + delay);
        _guarantees[guarantee].registeredUntil = registeredUntil;
        emit GuaranteeUnregistered(guarantee, registeredUntil);
    }

    /**
     * @inheritdoc ISafenetUserGuaranteesHandler
     */
    function isGuaranteeRegistered(address guarantee) public view returns (bool registered) {
        return
            block.timestamp >= _guarantees[guarantee].registeredAfter &&
            block.timestamp < _guarantees[guarantee].registeredUntil;
    }

    /**
     * @inheritdoc ISafenetUserGuaranteesHandler
     */
    function installGuarantee(address guarantee) external onlyRegisteredGuarantee(guarantee) {
        AccountConfiguration storage account = _accounts[msg.sender];

        account.lastModified = block.timestamp;
        require(account.guarantees.insert(guarantee), GuaranteeAlreadyInstalled());
        emit GuaranteeInstalled(msg.sender, guarantee);
    }

    /**
     * @inheritdoc ISafenetUserGuaranteesHandler
     */
    function uninstallGuarantee(address guarantee) external {
        AccountConfiguration storage account = _accounts[msg.sender];

        account.lastModified = block.timestamp;
        require(account.guarantees.remove(guarantee), GuaranteeNotInstalled());
        emit GuaranteeUninstalled(msg.sender, guarantee);
    }

    /**
     * @inheritdoc ISafenetUserGuaranteesHandler
     */
    function proveGuarantee(
        Attestation.Handle memory attestationHandle,
        address guarantee,
        bytes calldata data
    )
        external
        onlyInstalledGuarantee(attestationHandle.safe, guarantee)
        onlyNotProvenGuarantee(attestationHandle, guarantee)
    {
        AttestationGuarantees storage proof = _getProof(attestationHandle);
        proof.provenGuarantees.insert(guarantee);
        ISafenetGuarantee(guarantee).prove(attestationHandle, data);
        emit GuaranteeProven(attestationHandle, guarantee);
    }

    /**
     * @inheritdoc ISafenetUserGuaranteesHandler
     */
    function isGuaranteeInstalled(address account, address guarantee) public view returns (bool installed) {
        return _accounts[account].guarantees.values[guarantee];
    }

    /**
     * @inheritdoc ISafenetUserGuaranteesHandler
     */
    function isGuaranteeProven(
        Attestation.Handle memory attestationHandle,
        address guarantee
    ) public view returns (bool proven) {
        return _getProof(attestationHandle).provenGuarantees.values[guarantee];
    }

    /**
     * @inheritdoc ISafenetUserGuaranteesHandler
     */
    function isAttestationProvenNow(Attestation.Handle memory attestationHandle) public view returns (bool proven) {
        AttestationGuarantees storage proof = _getProof(attestationHandle);
        AccountConfiguration storage account = _accounts[attestationHandle.safe];
        return
            proof.provenGuarantees.cardinal == account.guarantees.cardinal &&
            account.lastModified <= attestationHandle.attestationTimestamp;
    }

    /**
     * @notice Gets the guarantees that have been proven for a given attestation.
     * @param a The handle to the attestation to get a proof for.
     * @return proof The guarantees that have been proven for the attestation.
     */
    function _getProof(Attestation.Handle memory a) private view returns (AttestationGuarantees storage proof) {
        return _proofs[a.attestationHash][a.safe][a.attestationTimestamp];
    }
}
