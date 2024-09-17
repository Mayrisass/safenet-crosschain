// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.26;

import {Test, console} from "forge-std/Test.sol";
import {Escrow} from "../src/Escrow.sol";
import {Paymaster} from "../src/Paymaster.sol";
import {Debit} from "../src/interfaces/Debit.sol";
import {Client} from "@ccip/libraries/Client.sol";
import {MockERC20} from "forge-std/mocks/MockERC20.sol";

error InvalidPaymaster();
error InvalidWithdrawDelay();
error InvalidSpenderRemoveDelay();
error InvalidTokenAmount();
error DelayPeriodNotOver();
error InvalidSender(address sender);
error InsufficientBalance();
error MessageAlreadyProcessed();

contract ERC20 is MockERC20 {
    constructor() {
        initialize("MockERC20", "MERC", 18);
    }

    function mint(address account, uint256 amount) public {
        _totalSupply += amount;
        _balanceOf[account] += amount;
    }
}

contract EscrowTest is Test {
    address router;
    address paymaster;
    address entryPoint;
    uint256 delay;
    uint256 spenderDelay;

    Escrow public escrow;
    address token;

    address user;
    address spender;
    uint64 spendingChainID;
    uint256 amount;

    function setUp() public {
        router = makeAddr("router");
        entryPoint = makeAddr("entryPoint");
        paymaster = address(new Paymaster(address(this), entryPoint, router));
        delay = 100;
        spenderDelay = 100;

        escrow = new Escrow(paymaster, router, delay, spenderDelay);
        token = address(new ERC20());

        user = makeAddr("user");
        spender = makeAddr("spender");
        spendingChainID = 100;
        amount = 1e18;
    }

    function test_checkDeployment() public view {
        assertEq(escrow.PAYMASTER(), paymaster);
        assertEq(escrow.getRouter(), router);
        assertEq(escrow.WITHDRAW_DELAY(), delay);
    }

    function testRevert_deploymentPaymaster() public {
        vm.expectRevert(InvalidPaymaster.selector);
        escrow = new Escrow(address(0), router, delay, spenderDelay);
    }

    function testRevert_deploymentWithdrawDelay() public {
        vm.expectRevert(InvalidWithdrawDelay.selector);
        escrow = new Escrow(paymaster, router, 0, spenderDelay);
    }

    function testRevert_deploymentSpenderDelay() public {
        vm.expectRevert(InvalidSpenderRemoveDelay.selector);
        escrow = new Escrow(paymaster, router, delay, 0);
    }

    function test_deposit() public {
        ERC20(token).mint(address(this), amount);
        ERC20(token).approve(address(escrow), amount);

        vm.expectEmit(address(escrow));
        emit Escrow.Deposit(address(this), token, amount);
        escrow.deposit(token, amount);

        (, uint256 availableBalance) = escrow.balanceOf(token, address(this));
        assertEq(availableBalance, amount);
    }

    function testFuzz_deposit(address anyUser, uint256 value) public {
        ERC20(token).mint(anyUser, value);

        vm.startPrank(anyUser);
        ERC20(token).approve(address(escrow), value);
        escrow.deposit(token, value);
        vm.stopPrank();

        (, uint256 availableBalance) = escrow.balanceOf(token, anyUser);
        assertEq(availableBalance, value);
    }

    function test_allowSpender() public {
        assert(!escrow.isSpenderAllowed(address(this), spendingChainID, spender));

        address prevSpender = escrow.getSpender(address(this), spendingChainID);
        vm.expectEmit(address(escrow));
        emit Escrow.SpenderUpdated(address(this), spendingChainID, prevSpender, spender);
        escrow.allowSpender(spendingChainID, spender);

        assert(escrow.isSpenderAllowed(address(this), spendingChainID, spender));
    }

    function testFuzz_allowSpender(uint256 randomChainID, address randomSpender) public {
        vm.assume(!escrow.isSpenderAllowed(address(this), randomChainID, randomSpender));

        address prevSpender = escrow.getSpender(address(this), spendingChainID);
        vm.expectEmit(address(escrow));
        emit Escrow.SpenderUpdated(address(this), randomChainID, prevSpender, randomSpender);
        escrow.allowSpender(randomChainID, randomSpender);

        assert(escrow.isSpenderAllowed(address(this), randomChainID, randomSpender));
    }

    function test_initiateWithdrawal() public {
        ERC20(token).mint(address(this), amount);
        ERC20(token).approve(address(escrow), amount);
        escrow.deposit(token, amount);
        (, uint256 availableBalance) = escrow.balanceOf(token, address(this));
        assertEq(availableBalance, amount);

        vm.expectEmit(address(escrow));
        emit Escrow.UserWithdrawInitiated(address(this), token, amount);
        escrow.initiateWithdraw(token);

        uint256 totalBalance;
        (totalBalance, availableBalance) = escrow.balanceOf(token, address(this));
        assertEq(totalBalance, amount);
        assertEq(availableBalance, 0);
        uint256 currentTimestamp = vm.getBlockTimestamp();
        (uint256 withdrawAmount, uint256 withdrawTimestamp) = escrow.userWithdrawInfo(token, address(this));
        assertEq(withdrawAmount, amount);
        assert(withdrawTimestamp >= currentTimestamp + delay);
    }

    function testRevert_initiateWithdrawal() public {
        vm.expectRevert(InvalidTokenAmount.selector);
        escrow.initiateWithdraw(token);
    }

    function testFuzz_initiateWithdrawal(address anyUser, uint256 value) public {
        vm.assume(value > 0);

        ERC20(token).mint(anyUser, value);

        vm.startPrank(anyUser);
        ERC20(token).approve(address(escrow), value);
        escrow.deposit(token, value);
        (, uint256 availableBalance) = escrow.balanceOf(token, anyUser);
        assertEq(availableBalance, value);
        escrow.initiateWithdraw(token);
        (, availableBalance) = escrow.balanceOf(token, anyUser);
        assertEq(availableBalance, 0);
        vm.stopPrank();

        uint256 currentTimestamp = vm.getBlockTimestamp();
        (uint256 withdrawAmount, uint256 withdrawTimestamp) = escrow.userWithdrawInfo(token, anyUser);
        assertEq(withdrawAmount, value);
        assert(withdrawTimestamp >= currentTimestamp + delay);
    }

    function test_withdrawal() public {
        ERC20(token).mint(address(this), amount);
        ERC20(token).approve(address(escrow), amount);
        escrow.deposit(token, amount);
        escrow.initiateWithdraw(token);
        (uint256 withdrawAmount,) = escrow.userWithdrawInfo(token, address(this));

        skip(delay);
        uint256 userBalanceBefore = ERC20(token).balanceOf(address(this));

        vm.expectEmit(address(escrow));
        emit Escrow.UserWithdraw(address(this), token, withdrawAmount);
        escrow.withdraw(token);

        uint256 userBalanceAfter = ERC20(token).balanceOf(address(this));
        assertEq(userBalanceAfter, userBalanceBefore + withdrawAmount);
    }

    function testRevert_withdrawal() public {
        ERC20(token).mint(address(this), amount);
        ERC20(token).approve(address(escrow), amount);
        escrow.deposit(token, amount);
        escrow.initiateWithdraw(token);

        vm.expectRevert(DelayPeriodNotOver.selector);
        escrow.withdraw(token);
    }

    function testFuzz_withdrawal(address anyUser, uint256 value) public {
        vm.assume(value > 0);
        vm.assume(anyUser != address(escrow));

        ERC20(token).mint(anyUser, value);

        vm.startPrank(anyUser);
        ERC20(token).approve(address(escrow), value);
        escrow.deposit(token, value);
        escrow.initiateWithdraw(token);
        (uint256 withdrawAmount,) = escrow.userWithdrawInfo(token, anyUser);

        skip(delay);
        uint256 userBalanceBefore = ERC20(token).balanceOf(anyUser);
        escrow.withdraw(token);
        vm.stopPrank();

        uint256 userBalanceAfter = ERC20(token).balanceOf(anyUser);
        assertEq(userBalanceAfter, userBalanceBefore + withdrawAmount);
    }

    function test_initiateWithdrawThenDeposit() public {
        ERC20(token).mint(address(this), amount);
        ERC20(token).approve(address(escrow), amount);
        escrow.deposit(token, amount);
        (, uint256 availableBalance) = escrow.balanceOf(token, address(this));
        assertEq(availableBalance, amount);

        vm.expectEmit(address(escrow));
        emit Escrow.UserWithdrawInitiated(address(this), token, amount);
        escrow.initiateWithdraw(token);

        (, availableBalance) = escrow.balanceOf(token, address(this));
        assertEq(availableBalance, 0);
        (uint256 withdrawAmount,) = escrow.userWithdrawInfo(token, address(this));
        assertEq(withdrawAmount, amount);

        ERC20(token).mint(address(this), amount);
        ERC20(token).approve(address(escrow), amount);
        escrow.deposit(token, amount);

        (, availableBalance) = escrow.balanceOf(token, address(this));
        assertEq(availableBalance, amount * 2);
        (withdrawAmount,) = escrow.userWithdrawInfo(token, address(this));
        assertEq(withdrawAmount, 0);
    }

    function test_ccipMessageReceived() public {
        ERC20(token).mint(user, amount);

        vm.startPrank(user);
        ERC20(token).approve(address(escrow), amount);
        escrow.deposit(token, amount);

        uint256 beforePaymasterBalance = ERC20(token).balanceOf(paymaster);
        (, uint256 availableBalance) = escrow.balanceOf(token, user);
        assertEq(availableBalance, amount);

        escrow.allowSpender(spendingChainID, spender);
        vm.stopPrank();

        Client.EVMTokenAmount[] memory destTokenAmounts;
        vm.prank(router);

        vm.expectEmit(address(escrow));
        emit Escrow.PaymasterWithdraw(paymaster, token, amount);
        emit Escrow.CCIPMessage(user, spender, token, amount);
        escrow.ccipReceive(
            Client.Any2EVMMessage({
                messageId: bytes32("0x1"),
                sender: abi.encode(paymaster),
                data: abi.encode(
                    Debit({depositor: user, beneficiary: paymaster, spender: spender, token: token, amount: amount})
                ),
                sourceChainSelector: spendingChainID,
                destTokenAmounts: destTokenAmounts // Doesn't matter
            })
        );

        uint256 afterPaymasterBalance = ERC20(token).balanceOf(paymaster);
        (, availableBalance) = escrow.balanceOf(token, user);
        assertEq(availableBalance, 0);
        assertEq(afterPaymasterBalance, beforePaymasterBalance + amount);
    }

    function testRevert_ccipMessageSender() public {
        address invalidSender = makeAddr("invalidSender");
        Client.EVMTokenAmount[] memory destTokenAmounts;
        vm.prank(router);
        vm.expectRevert(abi.encodeWithSelector(InvalidSender.selector, invalidSender));
        escrow.ccipReceive(
            Client.Any2EVMMessage({
                messageId: bytes32("0x1"),
                sender: abi.encode(invalidSender),
                data: abi.encode(
                    Debit({depositor: user, beneficiary: paymaster, spender: spender, token: token, amount: amount})
                ),
                sourceChainSelector: spendingChainID,
                destTokenAmounts: destTokenAmounts // Doesn't matter
            })
        );
    }

    function test_ccipMessageInsufficientFund() public {
        vm.prank(user);
        escrow.allowSpender(spendingChainID, spender);
        Client.EVMTokenAmount[] memory destTokenAmounts;
        vm.prank(router);
        vm.expectRevert(InsufficientBalance.selector);
        escrow.ccipReceive(
            Client.Any2EVMMessage({
                messageId: bytes32("0x1"),
                sender: abi.encode(paymaster),
                data: abi.encode(
                    Debit({depositor: user, beneficiary: paymaster, spender: spender, token: token, amount: amount})
                ),
                sourceChainSelector: spendingChainID,
                destTokenAmounts: destTokenAmounts // Doesn't matter
            })
        );
    }

    function testRevert_ccipMessageAlreadyProcessed() public {
        ERC20(token).mint(user, amount);

        vm.startPrank(user);
        ERC20(token).approve(address(escrow), amount);
        escrow.deposit(token, amount);

        (, uint256 availableBalance) = escrow.balanceOf(token, user);
        assertEq(availableBalance, amount);

        escrow.allowSpender(spendingChainID, spender);
        vm.stopPrank();

        Client.EVMTokenAmount[] memory destTokenAmounts;
        vm.startPrank(router);
        escrow.ccipReceive(
            Client.Any2EVMMessage({
                messageId: bytes32("0x1"),
                sender: abi.encode(paymaster),
                data: abi.encode(
                    Debit({depositor: user, beneficiary: paymaster, spender: spender, token: token, amount: amount})
                ),
                sourceChainSelector: spendingChainID,
                destTokenAmounts: destTokenAmounts // Doesn't matter
            })
        );

        vm.expectRevert(MessageAlreadyProcessed.selector);
        escrow.ccipReceive(
            Client.Any2EVMMessage({
                messageId: bytes32("0x1"),
                sender: abi.encode(paymaster),
                data: abi.encode(
                    Debit({depositor: user, beneficiary: paymaster, spender: spender, token: token, amount: amount})
                ),
                sourceChainSelector: spendingChainID,
                destTokenAmounts: destTokenAmounts // Doesn't matter
            })
        );
        vm.stopPrank();
    }

    function testFuzz_ccipMessageReceived(
        address anyUser,
        uint256 value,
        bytes32 messageId,
        address spenderInDifferentChain,
        uint64 spenderChainID
    ) public {
        ERC20(token).mint(anyUser, value);

        vm.startPrank(anyUser);
        ERC20(token).approve(address(escrow), value);
        escrow.deposit(token, value);

        uint256 beforePaymasterBalance = ERC20(token).balanceOf(paymaster);
        (, uint256 availableBalance) = escrow.balanceOf(token, anyUser);
        assertEq(availableBalance, value);

        escrow.allowSpender(spenderChainID, spenderInDifferentChain);
        vm.stopPrank();

        Client.EVMTokenAmount[] memory destTokenAmounts;
        vm.prank(router);
        escrow.ccipReceive(
            Client.Any2EVMMessage({
                messageId: messageId,
                sender: abi.encode(paymaster),
                data: abi.encode(
                    Debit({
                        depositor: anyUser,
                        beneficiary: paymaster,
                        spender: spenderInDifferentChain,
                        token: token,
                        amount: value
                    })
                ),
                sourceChainSelector: spenderChainID,
                destTokenAmounts: destTokenAmounts // Doesn't matter
            })
        );

        uint256 afterPaymasterBalance = ERC20(token).balanceOf(paymaster);
        (, availableBalance) = escrow.balanceOf(token, anyUser);
        assertEq(availableBalance, 0);
        assertEq(afterPaymasterBalance, beforePaymasterBalance + value);
    }
}
