// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.26;

import {SafeTransferLib} from "@solady/utils/SafeTransferLib.sol";
import {Client} from "@ccip/libraries/Client.sol";
import {CCIPReceiver} from "@ccip/applications/CCIPReceiver.sol";

import {Debit} from "../interfaces/Debit.sol";

/**
 * @title Debitor - A contract for debiting tokens from user accounts after x-chain spending.
 * @notice The contract uses CCIP for sending and receiving messages other chains about the tokens spent by the user.
 * @dev This is an experimental contract. Use at your own risk. Delay and access control for changing account chain
 *      configuration must be properly enforced, otherwise accounts can prevent debiting from working during the CCIP
 *      message delay period.
 * @author @safe-global/safe-protocol
 */
contract Debitor is CCIPReceiver {
    using SafeTransferLib for address;

    struct ChainConfiguration {
        mapping(address => bool) spenders;
        mapping(address => bool) paymasters;
    }

    /**
     * @dev Mapping of chain configuration per account, which includes allowed spenders and trusted paymasters.
     */
    mapping(address account => mapping(uint64 chainSelector => ChainConfiguration)) private _chainConfigurations;

    /**
     * @dev Mapping of message ID => processed boolean flag.
     */
    mapping(bytes32 messageId => bool processed) public messageProcessed;

    /**
     * @notice Event emitted when a spender is updated to spend tokens on behalf of the account on a chain.
     */
    event SpenderUpdated(address indexed account, uint64 chainSelector, address spender, bool allowed);

    /**
     * @notice Event emitted when a paymaster is trusted by an account on a chain.
     */
    event PaymasterUpdated(address indexed account, uint64 chainSelector, address paymaster, bool allowed);

    /**
     * @notice Event emitted when a CCIP message is received.
     */
    event Debited(address indexed paymaster, uint64 chainSelector, Debit debit);

    /**
     * @notice Error indicating that the sender is not a trusted paymaster.
     */
    error InvalidSender(address account, uint64 chainSelector, address sender);

    /**
     * @notice Error indicating that the spender is not registered by the user.
     */
    error InvalidSpender(address account, uint64 chainSelector, address spender);

    /**
     * @notice Error the debiting of funds failed.
     */
    error TransferFailed(address account, address beneficiary, address token, uint256 amount);

    /**
     * @notice Error indicating that the message is already processed.
     */
    error MessageAlreadyProcessed();

    constructor(address router) CCIPReceiver(router) {}

    /**
     * Returns whether the spender is allowed to spend tokens on behalf of the account on a different chain.
     * @param account The address of the account.
     * @param chainSelector The CCIP chain selector where the spender address is available.
     * @param spender The address of the spender.
     * @return allowed Whether or not the spender is allowed to spend tokens.
     */
    function isSpender(address account, uint64 chainSelector, address spender) external view returns (bool allowed) {
        return _chainConfigurations[account][chainSelector].spenders[spender];
    }

    /**
     * Sets whether or not a spender is allowed to spend tokens on behalf of the account on a different chain.
     * @param chainSelector The CCIP chain selector where the spender address is available.
     * @param spender The address of the spender.
     * @param allowed Whether or not the spender is allowed to spend tokens.
     */
    function setSpender(uint64 chainSelector, address spender, bool allowed) external {
        _chainConfigurations[msg.sender][chainSelector].spenders[spender] = allowed;
        emit SpenderUpdated(msg.sender, chainSelector, spender, allowed);
    }

    /**
     * Returns whether the paymaster is trusted by an account on a different chain.
     * @param account The address of the account.
     * @param chainSelector The CCIP chain selector of the paymaster contract.
     * @param paymaster The address of the paymaster.
     * @return trusted Whether or not the paymaster is trusted.
     */
    function isPaymaster(address account, uint64 chainSelector, address paymaster)
        external
        view
        returns (bool trusted)
    {
        return _chainConfigurations[account][chainSelector].paymasters[paymaster];
    }

    /**
     * Sets whether or not the paymaster is by an account on a different chain.
     * @param chainSelector The CCIP chain selector of the paymaster contract.
     * @param paymaster The address of the paymaster.
     * @param trusted Whether or not the paymaster is trusted.
     */
    function setPaymaster(uint64 chainSelector, address paymaster, bool trusted) external {
        _chainConfigurations[msg.sender][chainSelector].paymasters[paymaster] = trusted;
        emit PaymasterUpdated(msg.sender, chainSelector, paymaster, trusted);
    }

    /**
     * @dev Debit tokens from the depositor and send them to the beneficiary.
     * @param sender The sender of the cross-chain message, must be a trusted paymaster.
     * @param chainSelector The CCIP chain selector from where the message originated.
     * @param debit The debit details.
     */
    function _debitToPaymaster(address sender, uint64 chainSelector, Debit memory debit) internal {
        ChainConfiguration storage chainConfig = _chainConfigurations[debit.depositor][chainSelector];
        require(chainConfig.paymasters[sender], InvalidSender(debit.depositor, chainSelector, sender));
        require(chainConfig.spenders[debit.spender], InvalidSpender(debit.depositor, chainSelector, debit.spender));

        require(
            debit.token.trySafeTransferFrom(debit.depositor, debit.beneficiary, debit.amount),
            TransferFailed(debit.depositor, debit.beneficiary, debit.token, debit.amount)
        );
        emit Debited(sender, chainSelector, debit);
    }

    /**
     * @inheritdoc CCIPReceiver
     */
    function _ccipReceive(Client.Any2EVMMessage memory message) internal override {
        require(!messageProcessed[message.messageId], MessageAlreadyProcessed());
        messageProcessed[message.messageId] = true;

        address sender = abi.decode(message.sender, (address));
        _debitToPaymaster(sender, message.sourceChainSelector, abi.decode(message.data, (Debit)));
    }
}
