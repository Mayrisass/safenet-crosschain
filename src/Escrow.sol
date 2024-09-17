// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.26;

import {IEscrow} from "./interfaces/IEscrow.sol";
import {IERC20} from "forge-std/interfaces/IERC20.sol";
import {SafeTransferLib} from "@solady/utils/SafeTransferLib.sol";
import {Client} from "@ccip/libraries/Client.sol";
import {CCIPReceiver} from "@ccip/applications/CCIPReceiver.sol";
import {Debit} from "./interfaces/Debit.sol";

/**
 * @title Escrow - A contract to hold tokens that users can spend across different chains.
 * @notice The contract allows depositing ERC20 tokens and withdrawing them after a delay period.
 *         The contract uses CCIP for sending and receiving messages other chains about the tokens spent by the user.
 * @dev This is an experimental contract. Use at your own risk.
 * @author @safe-global/safe-protocol
 */
contract Escrow is IEscrow, CCIPReceiver {
    struct AccountInfo {
        uint256 amount; // Token balance of the account.
        uint256 withdrawTimestamp; // Token withdrawal timestamp (if any).
    }

    struct SpenderInfo {
        address spender; // Address of the spender.
        uint256 disallowTimestamp; // Timestamp after which the spender could be removed.
    }

    address public immutable PAYMASTER;
    uint256 public immutable WITHDRAW_DELAY;
    uint256 public immutable SPENDER_REMOVE_DELAY;

    /**
     * @dev Mapping of account address => token address => balance.
     */
    mapping(address => mapping(address => AccountInfo)) accountInfo;

    /**
     * @dev Mapping of account address => chain ID => spender.
     */
    mapping(address => mapping(uint256 => SpenderInfo)) spenderInfo;

    /**
     * @dev Mapping of message ID => processed boolean flag.
     */
    mapping(bytes32 => bool) public messageProcessed;

    /**
     * @notice Event emitted when a deposit is made.
     */
    event Deposit(address indexed depositor, address indexed token, uint256 amount);

    /**
     * @notice Event emitted when a spender is updated to spend tokens on behalf of the account on a chainID.
     */
    event SpenderUpdated(address indexed account, uint256 chainID, address prevSpender, address spender);

    /**
     * @notice Event emitted when a spender removal is initiated from the account on a chainID.
     */
    event SpenderRemoveInitiated(address indexed account, uint256 chainID, address spender);

    /**
     * @notice Event emitted when a spender is removed from the account on a chainID.
     */
    event SpenderRemoved(address indexed account, uint256 chainID, address spender);

    /**
     * @notice Event emitted when a withdraw request is initiated.
     */
    event UserWithdrawInitiated(address indexed account, address indexed token, uint256 amount);

    /**
     * @notice Event emitted when a withdraw request is executed by the user.
     */
    event UserWithdraw(address indexed account, address indexed token, uint256 amount);

    /**
     * @notice Event emitted when a paymaster withdraws tokens from the escrow.
     */
    event PaymasterWithdraw(address indexed paymaster, address indexed token, uint256 amount);

    /**
     * @notice Event emitted when a CCIP message is received.
     */
    event CCIPMessage(address indexed depositor, address indexed spender, address token, uint256 amount);

    /**
     * @notice Creates a new instance of the Escrow contract.
     * @param _paymaster The address of the paymaster contract.
     * @param _router The address of the CCIP router contract.
     * @param _withdrawDelay The minimum period in seconds after which token withdrawal can be performed.
     */
    constructor(address _paymaster, address _router, uint256 _withdrawDelay, uint256 _spenderRemoveDelay)
        CCIPReceiver(_router)
    {
        if (_paymaster == address(0)) revert InvalidPaymaster();
        if (_withdrawDelay == 0) revert InvalidWithdrawDelay();
        if (_spenderRemoveDelay == 0) revert InvalidSpenderRemoveDelay();
        PAYMASTER = _paymaster;
        WITHDRAW_DELAY = _withdrawDelay;
        SPENDER_REMOVE_DELAY = _spenderRemoveDelay;
    }

    /**
     * @inheritdoc IEscrow
     */
    function deposit(address token, uint256 amount) external override {
        SafeTransferLib.safeTransferFrom(token, msg.sender, address(this), amount);
        accountInfo[msg.sender][token].amount += amount;
        accountInfo[msg.sender][token].withdrawTimestamp = 0; // Question: Should we reset or not?
        emit Deposit(msg.sender, token, amount);
    }

    /**
     * @inheritdoc IEscrow
     */
    function allowSpender(uint256 chainID, address spender) external {
        address prevSpender = spenderInfo[msg.sender][chainID].spender;
        spenderInfo[msg.sender][chainID].spender = spender;
        emit SpenderUpdated(msg.sender, chainID, prevSpender, spender);
    }

    /**
     * @inheritdoc IEscrow
     */
    function initiateRemoveSpender(uint256 chainID, address spender) external {
        spenderInfo[msg.sender][chainID].disallowTimestamp = block.timestamp + SPENDER_REMOVE_DELAY;
        emit SpenderRemoveInitiated(msg.sender, chainID, spender);
    }

    /**
     * @inheritdoc IEscrow
     */
    function removeSpender(uint256 chainID) external {
        if (spenderInfo[msg.sender][chainID].disallowTimestamp > block.timestamp) revert DelayPeriodNotOver();
        address spender = spenderInfo[msg.sender][chainID].spender;
        delete spenderInfo[msg.sender][chainID];
        emit SpenderRemoved(msg.sender, chainID, spender);
    }

    /**
     * @inheritdoc IEscrow
     */
    function initiateWithdraw(address token) external override {
        AccountInfo memory account = accountInfo[msg.sender][token];
        if (account.amount == 0) revert InvalidTokenAmount();

        accountInfo[msg.sender][token].withdrawTimestamp = block.timestamp + WITHDRAW_DELAY;
        emit UserWithdrawInitiated(msg.sender, token, account.amount);
    }

    /**
     * @inheritdoc IEscrow
     */
    function withdraw(address token) external override returns (uint256 amount) {
        AccountInfo memory account = accountInfo[msg.sender][token];
        if (account.withdrawTimestamp > block.timestamp) revert DelayPeriodNotOver();

        // Skip external call if amount is 0. This can happen is user initiated withdrawal but CCIP router sent a
        // message that user spent tokens on some other chain.
        if (account.amount != 0) {
            IERC20(token).transfer(msg.sender, account.amount);
            amount = account.amount;
        }
        delete accountInfo[msg.sender][token];
        emit UserWithdraw(msg.sender, token, amount);
    }

    /**
     * @inheritdoc IEscrow
     */
    function balanceOf(address token, address account)
        external
        view
        override
        returns (uint256 totalBalance, uint256 availableBalance)
    {
        return (
            accountInfo[account][token].amount,
            accountInfo[account][token].withdrawTimestamp == 0 ? accountInfo[account][token].amount : 0
        );
    }

    /**
     * @inheritdoc IEscrow
     */
    function isSpenderAllowed(address account, uint256 chainID, address spender) external view returns (bool) {
        return spenderInfo[account][chainID].spender == spender;
    }

    /**
     * @inheritdoc IEscrow
     */
    function getSpender(address account, uint256 chainID) external view returns (address) {
        return spenderInfo[account][chainID].spender;
    }

    /**
     * @inheritdoc IEscrow
     */
    function userWithdrawInfo(address token, address depositor)
        external
        view
        override
        returns (uint256 amount, uint256 withdrawTimestamp)
    {
        AccountInfo memory account = accountInfo[depositor][token];
        return (account.withdrawTimestamp == 0 ? 0 : account.amount, account.withdrawTimestamp);
    }

    /**
     * @dev Debit the depositor's account balance in this chain and send the equivalent value to paymaster.
     * @param sender The sender of the cross-chain message. Should be the paymaster.
     * @param debit The debit details.
     */
    function debitToPaymaster(address sender, uint64 chainID, Debit memory debit) internal {
        if (sender != PAYMASTER) revert InvalidSender(sender);

        if (debit.spender != spenderInfo[debit.depositor][chainID].spender) revert InvalidSpender(debit.spender);

        if (accountInfo[debit.depositor][debit.token].amount < debit.amount) revert InsufficientBalance();

        accountInfo[debit.depositor][debit.token].amount -= debit.amount;
        IERC20(debit.token).transfer(debit.beneficiary, debit.amount);

        emit PaymasterWithdraw(PAYMASTER, debit.token, debit.amount);
        emit CCIPMessage(debit.depositor, debit.spender, debit.token, debit.amount);
    }

    /**
     * @notice Handle a received message
     * @param message The cross-chain message being received.
     */
    function _ccipReceive(Client.Any2EVMMessage memory message) internal override {
        bytes32 messageId = message.messageId; // Store the messageId
        if (messageProcessed[messageId]) revert MessageAlreadyProcessed(); // Check if the message has already been processed
        messageProcessed[messageId] = true; // Mark the message as processed

        address sender = abi.decode(message.sender, (address)); // Decode the sender address
        uint64 chainID = message.sourceChainSelector; // Decode the chain ID
        debitToPaymaster(sender, chainID, abi.decode(message.data, (Debit)));
    }
}
