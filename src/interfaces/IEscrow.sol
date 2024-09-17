// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.26;

interface IEscrow {
    /**
     * @notice Error indicating that the paymaster is invalid.
     */
    error InvalidPaymaster();

    /**
     * @notice Error indicating that the withdraw delay is invalid.
     */
    error InvalidWithdrawDelay();

    /**
     * @notice Error indicating that the spender remove delay is invalid.
     */
    error InvalidSpenderRemoveDelay();

    /**
     * @notice Error indicating that the token amount is invalid.
     */
    error InvalidTokenAmount();

    /**
     * @notice Error indicating that user attempted to withdraw tokens before the delay period is over.
     */
    error DelayPeriodNotOver();

    /**
     * @notice Error indicating that the sender is not the same as paymaster.
     */
    error InvalidSender(address sender);

    /**
     * @notice Error indicating that the spender is not registered by the user.
     */
    error InvalidSpender(address spender);

    /**
     * @notice Error indicating that the paymaster has insufficient balance.
     */
    error InsufficientBalance();

    /**
     * @notice Error indicating that the message is already processed.
     */
    error MessageAlreadyProcessed();

    /**
     * @notice Deposit tokens into the escrow contract.
     * @param token Address of the token to be deposited.
     * @param amount Amount of tokens to be deposited. This requires approval from the msg.sender to spend the tokens.
     */
    function deposit(address token, uint256 amount) external;

    /**
     * @notice Allow spender to spend tokens on behalf of the account on a different chain.
     * @param chainID The chain ID where the spender address is available.
     * @param spender The address of the spender.
     */
    function allowSpender(uint256 chainID, address spender) external;

    /**
     * @notice Initiates removal of spender from the account on a different chain.
     * @param chainID The chain ID where the spender address is available.
     * @param spender The address of the spender.
     */
    function initiateRemoveSpender(uint256 chainID, address spender) external;

    /**
     * @notice Removes spender from the account on a different chain.
     * @param chainID The chain ID where the spender address is available.
     */
    function removeSpender(uint256 chainID) external;

    /**
     * @notice Initiates the withdrawal of the tokens from the escrow contract. This can only be done by the user.
     *         The user can withdraw the tokens after WITHDRAW_DELAY period has passed. The contract does not permit
     *         partial withdrawal (for now).
     * @param token Address of the token.
     */
    function initiateWithdraw(address token) external;

    /**
     * @notice Withdraws tokens from the escrow contract. This can only be done after user initiated the withdrawal and
     *         the WITHDRAW_DELAY period has passed.
     * @param token Address of the token to be withdrawn.
     */
    function withdraw(address token) external returns (uint256);

    /**
     * @notice Returns the balance of the account for the given token address that the user can spend.
     *         The amount excludes the token amount that are in pending withdrawal state.
     * @param token Address of the token.
     * @param account Address of the account.
     * @return totalBalance Total balance of the account.
     * @return availableBalance Available balance of the account (Zero if withdraw initiated by user).
     */
    function balanceOf(address token, address account)
        external
        view
        returns (uint256 totalBalance, uint256 availableBalance);

    /**
     * @notice Returns true if the spender is allowed to spend tokens on behalf of the account.
     * @param account Address of the account.
     * @param chainID Chain ID where the spender address is available.
     * @param spender Address of the spender.
     */
    function isSpenderAllowed(address account, uint256 chainID, address spender) external view returns (bool);

    /**
     * @notice Returns the spender address for the given account and chain ID.
     * @param account Address of the account.
     * @param chainID Chain ID where the spender address is available.
     */
    function getSpender(address account, uint256 chainID) external view returns (address);

    /**
     * @notice Returns the withdraw amount and the timestamp when the withdraw is allowed.
     * @param token Address of the token.
     * @param depositor Address of the account which had deposited some funds.
     */
    function userWithdrawInfo(address token, address depositor) external view returns (uint256, uint256);
}
