// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ISafenetGuaranteeEngine} from "./interfaces/ISafenetGuaranteeEngine.sol";
import {AddressSet} from "./libraries/AddressSet.sol";

/**
 * @title Safenet Guarantee Engine
 * @notice An on-chain registry of verifiable Safenet guarantees. This contract lives on the Safenet home chain and is
 *         additionally responsible for keeping track of on-going verification flows and account configuration.
 */
contract SafenetGuaranteeEngine is Ownable, ISafenetGuaranteeEngine {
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
     * @inheritdoc ISafenetGuaranteeEngine
     * @dev A deregistered guarantee cannot be used for verification, therefore, an unregistration delay is necessary in
     *      order to permit pending attestations that make use of the guarantee to be verified and settled on-chain.
     *      Note that registration of a new guarantee is immediate, as it does not affect pending attestations.
     */
    uint256 public delay;

    /**
     * @notice Mapping of registered Safenet guarantees to the timestamp up until the registration is valid.
     */
    mapping(address guarantee => uint256 registeredUntil) private _guarantees;

    /**
     * @notice Mapping of guarantee configuration per user.
     * @dev The timestamp of the last modified configuration is stored for each account. Modifying the configuration for
     *      an account invalidates any proofs for attestations on earlier timestamps.
     */
    mapping(address account => AccountConfiguration) private _accounts;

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
     * @inheritdoc ISafenetGuaranteeEngine
     */
    function registerGuarantee(address guarantee) external onlyOwner {
        _guarantees[guarantee] = type(uint256).max;
        emit GuaranteeRegistered(guarantee);
    }

    /**
     * @inheritdoc ISafenetGuaranteeEngine
     */
    function unregisterGuarantee(address guarantee) external onlyOwner onlyRegisteredGuarantee(guarantee) {
        uint256 registeredUntil = block.timestamp + delay;
        _guarantees[guarantee] = registeredUntil;
        emit GuaranteeUnregistered(guarantee, registeredUntil);
    }

    /**
     * @inheritdoc ISafenetGuaranteeEngine
     */
    function isGuaranteeRegistered(address guarantee) public view returns (bool registered) {
        return _guarantees[guarantee] > block.timestamp;
    }

    /**
     * @inheritdoc ISafenetGuaranteeEngine
     */
    function installGuarantee(address guarantee) external onlyRegisteredGuarantee(guarantee) {
        AccountConfiguration storage account = _accounts[msg.sender];

        account.lastModified = block.timestamp;
        require(account.guarantees.insert(guarantee), GuaranteeAlreadyInstalled());
        emit GuaranteeInstalled(msg.sender, guarantee);
    }

    /**
     * @inheritdoc ISafenetGuaranteeEngine
     */
    function uninstallGuarantee(address guarantee) external {
        AccountConfiguration storage account = _accounts[msg.sender];

        account.lastModified = block.timestamp;
        require(account.guarantees.remove(guarantee), GuaranteeNotInstalled());
        emit GuaranteeUninstalled(msg.sender, guarantee);
    }

    /**
     * @inheritdoc ISafenetGuaranteeEngine
     */
    function isGuaranteeInstalled(address account, address guarantee) public view returns (bool installed) {
        return _accounts[account].guarantees.values[guarantee];
    }
}
