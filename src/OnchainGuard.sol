// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.26;

import {IModuleGuard, ITransactionGuard, Enum} from "./interfaces/IGuard.sol";
import {Enum} from "./libraries/Enum.sol";
import {IERC20} from "forge-std/interfaces/IERC20.sol";
import {ISafe} from "./interfaces/ISafe.sol";
import {Debitor, CCIPReceiver} from "./base/Debitor.sol";
import {IERC165} from "forge-std/interfaces/IERC165.sol";
import {OnchainRegistry} from "./base/OnchainRegistry.sol";

contract OnchainGuard is IModuleGuard, ITransactionGuard, OnchainRegistry, Debitor {
    uint256 public delay; // Delay for disabling guard and changing counterparty.

    mapping(address => uint256) public changeGuard;
    mapping(address => mapping(bytes4 => mapping(uint64 => mapping(address => mapping(bool => uint256))))) public
        changeChainAddress;
    mapping(address => mapping(address => uint256)) public changeCounterParty;
    mapping(address => address) public counterParty;

    // This is a best measure scenario. If there were previous allowances, this won't be able to track them.
    // Unless we add a function to update allowances (Pro: Better Tracking, Con: Counterparty can restrict token transfer until delay).
    mapping(address => mapping(address => uint256)) public totalAllowance;

    // This is used for the after checks as only the hash is passed during that check.
    mapping(bytes32 => address) public txDetails;

    error InvalidDelay(); // 0x4fbe5dba
    error DelayNotPassed(uint256 timestamp); // 0x6c14be28
    error UnauthorizedCounterParty(address counterParty); // 0x2af4d66e
    error DelegateCallNotAllowed(); // 0x0d89438e
    error TokenCallNotAllowed(); // 0x98a22e81
    error CallNotAllowed(); // 0x576b38b4
    error InvalidGasPrice(); // 0xf3eb44e5
    error ChainAddressCannotBeRemovedNow(); // 0x1aa74531
    error GuardCannotBeRemovedNow(); // 0x1a55d3e9

    event CounterPartyChangeInitiated(address indexed account, address indexed counterParty, uint256 timestamp);
    event CounterPartySet(address indexed account, address indexed oldCounterParty, address indexed newCounterParty);
    event ChainAddressChangeInitiated(
        address indexed account,
        bytes4 indexed selector,
        uint64 chainSelector,
        address indexed chainAddr,
        bool status,
        uint256 timestamp
    );
    event GuardRemovalInitiated(address indexed account, uint256 timestamp);

    constructor(uint256 _delay, address _router) Debitor(_router) {
        if (_delay == 0) revert InvalidDelay();
        delay = _delay;
    }

    /**
     * @notice Set the restricted address for the counterparty.
     * @param counterPartyAddr The counterparty for the safe account.
     * @dev This sets the counterparty immediately if no counterparty is set, else will set the timestamp if no delay is set.
     *      If the delay is set, then it is checked if the delay:
     *      - is over, then it updates the counterparty.
     *      - is not over, then it reverts.
     */
    function setCounterParty(address counterPartyAddr) external {
        // counterParty could be zero address as well if the intention is to remove it completely.

        // If there are no counterparty set, then set it directly to speed up the setup process.
        if (counterParty[msg.sender] == address(0)) {
            _setCounterParty(counterPartyAddr);
            return;
        }

        uint256 timestamp = changeCounterParty[msg.sender][counterPartyAddr];
        if (timestamp != 0) {
            // If the timestamp has passed, then we set the counterparty.
            if (timestamp <= block.timestamp) {
                changeCounterParty[msg.sender][counterPartyAddr] = 0;
                _setCounterParty(counterPartyAddr);
                return;
            }
            // If the timestamp has not passed, then we revert.
            else {
                revert DelayNotPassed(timestamp);
            }
        }
        // If there is no timestamp set, then we set the timestamp.
        else {
            changeCounterParty[msg.sender][counterPartyAddr] = block.timestamp + delay;

            emit CounterPartyChangeInitiated(msg.sender, counterPartyAddr, block.timestamp + delay);
        }
    }

    function _setCounterParty(address counterPartyAddr) internal {
        emit CounterPartySet(msg.sender, counterParty[msg.sender], counterPartyAddr);

        counterParty[msg.sender] = counterPartyAddr;
    }

    /**
     * @notice Initiate the chain address change process.
     * @param selector The selector of the chain address change function.
     * @param chainSelector The chain selector for the chain address.
     * @param chainAddr The chain address to change.
     * @param status The status of the chain address in bool.
     * @dev This sets the timestamp for the spender/paymaster change process by Safe.
     *      This call is allowed in the before check.
     */
    function initiateSetChainAddress(bytes4 selector, uint64 chainSelector, address chainAddr, bool status) external {
        changeChainAddress[msg.sender][selector][chainSelector][chainAddr][status] = block.timestamp + delay;
        emit ChainAddressChangeInitiated(
            msg.sender, selector, chainSelector, chainAddr, status, block.timestamp + delay
        );
    }

    /**
     * @notice Initiate the guard removal process.
     * @dev This sets the timestamp for the guard removal process by Safe.
     *      This call is allowed in the before check.
     */
    function initiateGuardRemoval() external {
        changeGuard[msg.sender] = block.timestamp + delay;
        emit GuardRemovalInitiated(msg.sender, block.timestamp + delay);
    }

    function supportsInterface(bytes4 interfaceId) public pure override(CCIPReceiver, IERC165) returns (bool) {
        return interfaceId == type(ITransactionGuard).interfaceId || interfaceId == type(IModuleGuard).interfaceId
            || interfaceId == type(IERC165).interfaceId || CCIPReceiver.supportsInterface(interfaceId);
    }

    /**
     * @inheritdoc IModuleGuard
     */
    function checkModuleTransaction(
        address to,
        uint256 value,
        bytes memory data,
        Enum.Operation operation,
        address module
    ) external override returns (bytes32 moduleTxHash) {
        // This is used for the after checks.
        moduleTxHash = keccak256(abi.encodePacked(to, value, data, operation, module));
        txDetails[moduleTxHash] = to;

        _checkBefore(to, data, operation);
    }

    /**
     * @inheritdoc IModuleGuard
     */
    function checkAfterModuleExecution(bytes32 txHash, bool) external override {
        _checkAfter(txHash);
    }

    /**
     * @inheritdoc ITransactionGuard
     */
    function checkTransaction(
        address to,
        uint256 value,
        bytes memory data,
        Enum.Operation operation,
        uint256 safeTxGas,
        uint256 baseGas,
        uint256 gasPrice,
        address gasToken,
        address payable refundReceiver,
        bytes memory,
        address
    ) external override {
        if (gasPrice != 0) revert InvalidGasPrice(); // This is only for the PoC, in production, we should allow gas price values.

        // This is used for the after checks.
        uint256 nonce = ISafe(msg.sender).nonce() - 1;
        bytes32 txDetailsHash = ISafe(msg.sender).getTransactionHash(
            to, value, data, Enum.Operation(operation), safeTxGas, baseGas, gasPrice, gasToken, refundReceiver, nonce
        );
        txDetails[txDetailsHash] = to;

        _checkBefore(to, data, operation);
    }

    /**
     * @inheritdoc ITransactionGuard
     */
    function checkAfterExecution(bytes32 hash, bool) external override {
        _checkAfter(hash);
    }

    function _checkBefore(address to, bytes memory data, Enum.Operation operation) internal {
        // Not allowing any kind of delegate call for this version.
        if (operation == Enum.Operation.DelegateCall) revert DelegateCallNotAllowed();

        // Only allowing approval and transfer based on total allowances.
        bytes4 selector;
        assembly {
            selector := mload(add(data, 32))
        }

        // address spender;
        uint256 amount;
        if (
            (
                isContractSelectorRestricted(counterParty[msg.sender], to, selector)
                    || isSelectorRestricted(counterParty[msg.sender], selector)
            ) && data.length >= 68
        ) {
            assembly {
                // spender := mload(add(data, 36))
                amount := mload(add(data, 68))
            }

            // Lenient Way

            // If the selector is an approve, we add to the total allowance, and then check during the after check.
            if (selector == IERC20(to).approve.selector) {
                totalAllowance[msg.sender][to] += amount;
            }

            // Harsh Way

            // We only allow approve call to the debitor, all the other calls are restricted.
            // if (!(selector == IERC20(to).approve.selector && spender == address(this))) revert TokenCallNotAllowed();
        }
        // If the call is to safe itself, then we check if it is changing the guard.
        // If it is, then we check if the delay was set and the delay is over.
        // Ideally, a counterparty should not provide any liquidity if the guard/spender/paymaster change is initiated.
        else if (to == msg.sender && selector == ISafe(msg.sender).setGuard.selector) {
            if (changeGuard[msg.sender] == 0 || changeGuard[msg.sender] > block.timestamp) {
                revert GuardCannotBeRemovedNow();
            }
            changeGuard[msg.sender] = 0;
        } else if (
            to == address(this) && (selector == this.setSpender.selector || selector == this.setPaymaster.selector)
        ) {
            uint64 chainSelector;
            address chainAddress; // Spender or Paymaster
            bool status; // Allowed or Trusted
            assembly {
                chainSelector := mload(add(data, 36))
                chainAddress := mload(add(data, 68))
                status := mload(add(data, 100))
            }
            if (
                changeChainAddress[msg.sender][selector][chainSelector][chainAddress][status] == 0
                    || changeChainAddress[msg.sender][selector][chainSelector][chainAddress][status] > block.timestamp
            ) {
                revert ChainAddressCannotBeRemovedNow();
            }
            changeChainAddress[msg.sender][selector][chainSelector][chainAddress][status] = 0;
        }
        // If the call is to a restricted address, then we revert.
        else if (isRestricted(counterParty[msg.sender], to, selector)) {
            revert CallNotAllowed();
        }
        // We could be more strict and restrict all other calls except the ones we allow.
        // So, instead of `isRestricted`, we could have `isAllowed` and allow calls to those contracts.
        // isRestricted Approach: Pros: More open for end user, Cons: Less secure for counterparty.
        // isAllowed Approach: Pros: More secure for counterparty, Cons: More restrictive for end user.
        // In both approach, counterparty will have to vet the contracts to decide to restrict or allow.
    }

    function _checkAfter(bytes32 txHash) internal {
        address to = txDetails[txHash];
        txDetails[txHash] = address(0);

        if (totalAllowance[msg.sender][to] != 0) {
            if (IERC20(to).balanceOf(msg.sender) < totalAllowance[msg.sender][to]) revert TokenCallNotAllowed();
        }
    }
}
