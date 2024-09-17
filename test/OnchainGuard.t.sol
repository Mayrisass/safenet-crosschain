// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.26;

import {Test, console} from "forge-std/Test.sol";
import {OnchainGuard} from "../src/OnchainGuard.sol";
import {MockERC20} from "forge-std/mocks/MockERC20.sol";
import {Enum, Safe} from "@safe-global/contracts/Safe.sol";
import {SafeProxyFactory} from "@safe-global/contracts/proxies/SafeProxyFactory.sol";
import {SafeProxy} from "@safe-global/contracts/proxies/SafeProxy.sol";

error InvalidDelay();
error InvalidRegistry();
error DelayNotPassed(uint256 timestamp);
error UnauthorizedCounterParty(address counterParty);
error DelegateCallNotAllowed();
error TokenCallNotAllowed();
error CallNotAllowed();
error InvalidGasPrice();
error ChainAddressCannotBeRemovedNow();
error GuardCannotBeRemovedNow();

contract Dummy {
    uint256 public value;

    function setValue(uint256 newValue) external {
        value = newValue;
    }
}

contract ERC20 is MockERC20 {
    constructor() {
        initialize("MockERC20", "MERC", 18);
    }

    function mint(address account, uint256 amount) public {
        _mint(account, amount);
    }

    function burn(address from, uint256 amount) public {
        _burn(from, amount);
    }
}

contract OnchainGuardTest is Test {
    // keccak256("guard_manager.guard.address")
    bytes32 internal constant GUARD_STORAGE_SLOT = 0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8;

    uint256 delay;

    address wallet;
    uint256 walletPk;

    address someAddr;

    OnchainGuard guard;
    ERC20 token;
    ERC20 tokenB;
    Dummy dummy;

    address router;
    address counterParty;
    address newCounterParty;
    address[] public owners = new address[](1);

    address public singleton;
    Safe public safe;
    SafeProxyFactory public safeProxyFactory;

    uint256 public threshold = 1;

    function setUp() public {
        delay = 100;
        someAddr = makeAddr("someAddr");
        router = makeAddr("router");
        counterParty = makeAddr("counterParty");
        newCounterParty = makeAddr("newCounterParty");

        // Creating wallet for testing purposes.
        (wallet, walletPk) = makeAddrAndKey("Wallet");

        // Setting owners.
        owners = [wallet];

        // Creating Module for Testing.
        guard = new OnchainGuard(delay, router);

        // Creating ERC20 Token for testing.
        token = new ERC20();

        // Creating Dummy Contract for testing.
        dummy = new Dummy();

        vm.startPrank(wallet);

        // Setting up safe wallet.
        singleton = address(new Safe());
        safeProxyFactory = new SafeProxyFactory();
        bytes memory setupData = abi.encodeWithSelector(
            Safe.setup.selector, owners, threshold, address(0), "0x", address(0), address(0), 0, payable(address(0))
        );

        uint256 salt = 1;
        safe = Safe(payable(safeProxyFactory.createProxyWithNonce(singleton, setupData, salt)));

        // Creating Tx Data and Hash to enable guard.
        uint256 _safeNonce = safe.nonce();
        bytes memory enableGuardData = abi.encodeWithSignature("setGuard(address)", address(guard));
        bytes32 enableGuardTxHash = safe.getTransactionHash(
            address(safe), 0, enableGuardData, Enum.Operation.Call, 0, 0, 0, address(0), address(0), _safeNonce
        );
        vm.stopPrank();

        // Creating signed content for safe wallet.
        bytes memory sig;

        {
            (uint8 v0, bytes32 r0, bytes32 s0) = vm.sign(walletPk, enableGuardTxHash);
            sig = abi.encodePacked(r0, s0, v0);
        }

        // Tx to enable guard.
        bool status = safe.execTransaction(
            address(safe), 0, enableGuardData, Enum.Operation.Call, 0, 0, 0, address(0), payable(address(0)), sig
        );

        assertTrue(status);
    }

    function testGuardEnabled() public view {
        address guardAddr = abi.decode(safe.getStorageAt(uint256(GUARD_STORAGE_SLOT), 1), (address));
        assert(guardAddr == address(guard));
    }

    function testInitialCounterpartySet() public {
        assert(guard.counterParty(address(safe)) == address(0));

        vm.prank(address(safe)); // Prank the safe wallet to make it the msg.sender.
        guard.setCounterParty(counterParty);

        assert(guard.counterParty(address(safe)) == counterParty);
    }

    function testInitiateCounterPartySet() public {
        assert(guard.counterParty(address(safe)) == address(0));

        vm.prank(address(safe));
        guard.setCounterParty(counterParty);

        assert(guard.changeCounterParty(address(safe), newCounterParty) == 0);

        vm.prank(address(safe));
        guard.setCounterParty(newCounterParty);

        assert(guard.counterParty(address(safe)) == counterParty);
        assert(guard.changeCounterParty(address(safe), newCounterParty) != 0);
    }

    function testConfirmCounterPartySet() public {
        assert(guard.counterParty(address(safe)) == address(0));

        vm.prank(address(safe));
        guard.setCounterParty(counterParty);

        vm.prank(address(safe));
        guard.setCounterParty(newCounterParty);

        skip(delay);

        vm.prank(address(safe));
        guard.setCounterParty(newCounterParty);

        assert(guard.changeCounterParty(address(safe), newCounterParty) == 0);
        assert(guard.counterParty(address(safe)) == newCounterParty);
    }

    function testErrorConfirmCounterPartySet() public {
        assert(guard.counterParty(address(safe)) == address(0));

        vm.prank(address(safe));
        guard.setCounterParty(counterParty);

        vm.prank(address(safe));
        guard.setCounterParty(newCounterParty);
        uint256 actualDelay = vm.getBlockTimestamp() + delay;

        skip(delay - 1); // Delay is not over yet to confirm the counterparty.

        vm.prank(address(safe));
        vm.expectRevert(abi.encodeWithSelector(DelayNotPassed.selector, actualDelay));
        guard.setCounterParty(newCounterParty);
    }

    function testInitiateGuardRemoval() public {
        assert(guard.changeGuard(address(safe)) == 0);

        vm.prank(address(safe));
        guard.initiateGuardRemoval();

        uint256 actualDelay = vm.getBlockTimestamp() + delay;

        assert(guard.changeGuard(address(safe)) == actualDelay);
    }

    function testConfirmGuardRemoval() public {
        vm.prank(address(safe));
        guard.initiateGuardRemoval();

        skip(delay);

        // Creating Tx Data and Hash to disable guard.
        uint256 _safeNonce = safe.nonce();
        bytes memory disableGuardData = abi.encodeWithSignature("setGuard(address)", address(0));
        bytes32 disableGuardTxHash = safe.getTransactionHash(
            address(safe), 0, disableGuardData, Enum.Operation.Call, 0, 0, 0, address(0), address(0), _safeNonce
        );

        // Creating signed content for safe wallet.
        bytes memory sig;
        {
            (uint8 v0, bytes32 r0, bytes32 s0) = vm.sign(walletPk, disableGuardTxHash);
            sig = abi.encodePacked(r0, s0, v0);
        }

        // Tx to disable guard.
        bool status = safe.execTransaction(
            address(safe), 0, disableGuardData, Enum.Operation.Call, 0, 0, 0, address(0), payable(address(0)), sig
        );
        assertTrue(status);

        address guardAddr = abi.decode(safe.getStorageAt(uint256(GUARD_STORAGE_SLOT), 1), (address));
        assert(guardAddr == address(0));
        assert(guard.changeGuard(address(safe)) == 0);
    }

    function testErrorConfirmGuardRemovalBeforeDelay() public {
        vm.prank(address(safe));
        guard.initiateGuardRemoval();

        skip(delay - 1);

        // Creating Tx Data and Hash to disable guard.
        uint256 _safeNonce = safe.nonce();
        bytes memory disableGuardData = abi.encodeWithSignature("setGuard(address)", address(0));
        bytes32 disableGuardTxHash = safe.getTransactionHash(
            address(safe), 0, disableGuardData, Enum.Operation.Call, 0, 0, 0, address(0), address(0), _safeNonce
        );

        // Creating signed content for safe wallet.
        bytes memory sig;
        {
            (uint8 v0, bytes32 r0, bytes32 s0) = vm.sign(walletPk, disableGuardTxHash);
            sig = abi.encodePacked(r0, s0, v0);
        }

        // Tx to disable guard.
        vm.expectRevert(GuardCannotBeRemovedNow.selector);
        bool status = safe.execTransaction(
            address(safe), 0, disableGuardData, Enum.Operation.Call, 0, 0, 0, address(0), payable(address(0)), sig
        );
        assertTrue(!status);
    }

    function testErrorConfirmGuardRemovalWithoutDelay() public {
        // Creating Tx Data and Hash to disable guard.
        uint256 _safeNonce = safe.nonce();
        bytes memory disableGuardData = abi.encodeWithSignature("setGuard(address)", address(0));
        bytes32 disableGuardTxHash = safe.getTransactionHash(
            address(safe), 0, disableGuardData, Enum.Operation.Call, 0, 0, 0, address(0), address(0), _safeNonce
        );

        // Creating signed content for safe wallet.
        bytes memory sig;
        {
            (uint8 v0, bytes32 r0, bytes32 s0) = vm.sign(walletPk, disableGuardTxHash);
            sig = abi.encodePacked(r0, s0, v0);
        }

        // Tx to disable guard.
        vm.expectRevert(GuardCannotBeRemovedNow.selector);
        bool status = safe.execTransaction(
            address(safe), 0, disableGuardData, Enum.Operation.Call, 0, 0, 0, address(0), payable(address(0)), sig
        );
        assertTrue(!status);
    }

    function testErrorDelegateCall() public {
        // Creating Tx Data and Hash to disable guard.
        uint256 _safeNonce = safe.nonce();
        bytes memory delegateCallData = abi.encodeWithSignature("setValue(uint256)", 123);
        bytes32 delegateCallTxHash = safe.getTransactionHash(
            address(safe), 0, delegateCallData, Enum.Operation.DelegateCall, 0, 0, 0, address(0), address(0), _safeNonce
        );

        // Creating signed content for safe wallet.
        bytes memory sig;
        {
            (uint8 v0, bytes32 r0, bytes32 s0) = vm.sign(walletPk, delegateCallTxHash);
            sig = abi.encodePacked(r0, s0, v0);
        }

        // Tx to try doing delegate call.
        vm.expectRevert(DelegateCallNotAllowed.selector);
        bool status = safe.execTransaction(
            address(safe),
            0,
            delegateCallData,
            Enum.Operation.DelegateCall,
            0,
            0,
            0,
            address(0),
            payable(address(0)),
            sig
        );
        assertTrue(!status);
    }

    function testApproval() public {
        uint256 value = 100;
        uint256 approveValue = value / 2;
        ERC20(token).mint(address(safe), value);

        vm.prank(address(safe));
        guard.setCounterParty(counterParty);

        vm.prank(counterParty);
        guard.setSelectorRestriction(ERC20(token).approve.selector, true);

        // Creating Tx Data and Hash.
        uint256 _safeNonce = safe.nonce();
        bytes memory tokenpproveData = abi.encodeWithSignature("approve(address,uint256)", someAddr, approveValue);
        bytes32 tokenpproveTxHash = safe.getTransactionHash(
            address(token), 0, tokenpproveData, Enum.Operation.Call, 0, 0, 0, address(0), address(0), _safeNonce
        );

        // Creating signed content for safe wallet.
        bytes memory sig;
        {
            (uint8 v0, bytes32 r0, bytes32 s0) = vm.sign(walletPk, tokenpproveTxHash);
            sig = abi.encodePacked(r0, s0, v0);
        }

        // Tx to approve token transfer.
        bool status = safe.execTransaction(
            address(token), 0, tokenpproveData, Enum.Operation.Call, 0, 0, 0, address(0), payable(address(0)), sig
        );
        assertTrue(status);

        assert(token.allowance(address(safe), someAddr) == approveValue);
        assert(guard.totalAllowance(address(safe), address(token)) == approveValue);
    }

    function testApprovalError() public {
        uint256 value = 100;
        uint256 approveValue = value * 2;
        ERC20(token).mint(address(safe), value);

        vm.prank(address(safe));
        guard.setCounterParty(counterParty);

        vm.prank(counterParty);
        guard.setSelectorRestriction(ERC20(token).approve.selector, true);

        // Creating Tx Data and Hash.
        uint256 _safeNonce = safe.nonce();
        bytes memory tokenpproveData = abi.encodeWithSignature("approve(address,uint256)", someAddr, approveValue);
        bytes32 tokenpproveTxHash = safe.getTransactionHash(
            address(token), 0, tokenpproveData, Enum.Operation.Call, 0, 0, 0, address(0), address(0), _safeNonce
        );

        // Creating signed content for safe wallet.
        bytes memory sig;
        {
            (uint8 v0, bytes32 r0, bytes32 s0) = vm.sign(walletPk, tokenpproveTxHash);
            sig = abi.encodePacked(r0, s0, v0);
        }

        // Tx to approve token transfer.
        vm.expectRevert(TokenCallNotAllowed.selector);
        bool status = safe.execTransaction(
            address(token), 0, tokenpproveData, Enum.Operation.Call, 0, 0, 0, address(0), payable(address(0)), sig
        );
        assertTrue(!status);
    }

    function testTransferError() public {
        uint256 value = 100;
        uint256 approveValue = value / 2;
        ERC20(token).mint(address(safe), value);

        vm.prank(address(safe));
        guard.setCounterParty(counterParty);

        vm.prank(counterParty);
        guard.setSelectorRestriction(ERC20(token).approve.selector, true);

        // Creating Tx Data and Hash.
        uint256 _safeNonce = safe.nonce();
        bytes memory tokenpproveData = abi.encodeWithSignature("approve(address,uint256)", someAddr, approveValue);
        bytes32 tokenpproveTxHash = safe.getTransactionHash(
            address(token), 0, tokenpproveData, Enum.Operation.Call, 0, 0, 0, address(0), address(0), _safeNonce
        );

        // Creating signed content for safe wallet.
        bytes memory sig;
        {
            (uint8 v0, bytes32 r0, bytes32 s0) = vm.sign(walletPk, tokenpproveTxHash);
            sig = abi.encodePacked(r0, s0, v0);
        }

        // Tx to approve token transfer.
        bool status = safe.execTransaction(
            address(token), 0, tokenpproveData, Enum.Operation.Call, 0, 0, 0, address(0), payable(address(0)), sig
        );
        assertTrue(status);

        // Creating Tx Data and Hash.
        _safeNonce = safe.nonce();
        bytes memory tokenTransferData = abi.encodeWithSignature("transfer(address,uint256)", someAddr, value);
        bytes32 tokenTransferTxHash = safe.getTransactionHash(
            address(token), 0, tokenTransferData, Enum.Operation.Call, 0, 0, 0, address(0), address(0), _safeNonce
        );

        // Creating signed content for safe wallet.
        {
            (uint8 v0, bytes32 r0, bytes32 s0) = vm.sign(walletPk, tokenTransferTxHash);
            sig = abi.encodePacked(r0, s0, v0);
        }

        // Tx to tranfer token.
        vm.expectRevert(TokenCallNotAllowed.selector);
        status = safe.execTransaction(
            address(token), 0, tokenTransferData, Enum.Operation.Call, 0, 0, 0, address(0), payable(address(0)), sig
        );
        assertTrue(!status);
    }

    function testErrorRestrictedContracts() public {
        vm.prank(address(safe));
        guard.setCounterParty(counterParty);

        vm.prank(counterParty);
        guard.setContractRestriction(address(dummy), true);

        // Creating Tx Data and Hash.
        uint256 _safeNonce = safe.nonce();
        bytes memory setValueData = abi.encodeWithSignature("setValue(uint256)", 123);
        bytes32 setValueTxHash = safe.getTransactionHash(
            address(dummy), 0, setValueData, Enum.Operation.Call, 0, 0, 0, address(0), address(0), _safeNonce
        );

        // Creating signed content for safe wallet.
        bytes memory sig;
        {
            (uint8 v0, bytes32 r0, bytes32 s0) = vm.sign(walletPk, setValueTxHash);
            sig = abi.encodePacked(r0, s0, v0);
        }

        // Tx to set value.
        vm.expectRevert(CallNotAllowed.selector);
        bool status = safe.execTransaction(
            address(dummy), 0, setValueData, Enum.Operation.Call, 0, 0, 0, address(0), payable(address(0)), sig
        );
        assertTrue(!status);
    }

    function testBalanceError() public {
        uint256 value = 100;
        uint256 approveValue = value / 2;
        ERC20(token).mint(address(safe), value);

        vm.prank(address(safe));
        guard.setCounterParty(counterParty);

        vm.prank(counterParty);
        guard.setSelectorRestriction(ERC20(token).approve.selector, true);
        // Here we are purposefully not adding the burn check to see if the onchain guard still protect from the balance change.

        // Creating Tx Data and Hash to disable guard.
        uint256 _safeNonce = safe.nonce();
        bytes memory tokenpproveData = abi.encodeWithSignature("approve(address,uint256)", someAddr, approveValue);
        bytes32 tokenpproveTxHash = safe.getTransactionHash(
            address(token), 0, tokenpproveData, Enum.Operation.Call, 0, 0, 0, address(0), address(0), _safeNonce
        );

        // Creating signed content for safe wallet.
        bytes memory sig;
        {
            (uint8 v0, bytes32 r0, bytes32 s0) = vm.sign(walletPk, tokenpproveTxHash);
            sig = abi.encodePacked(r0, s0, v0);
        }

        // Tx to approve token transfer.
        bool status = safe.execTransaction(
            address(token), 0, tokenpproveData, Enum.Operation.Call, 0, 0, 0, address(0), payable(address(0)), sig
        );
        assertTrue(status);

        // Creating Tx Data and Hash.
        _safeNonce = safe.nonce();
        bytes memory burnData = abi.encodeWithSignature("burn(address,uint256)", address(safe), value);
        bytes32 burnTxHash = safe.getTransactionHash(
            address(token), 0, burnData, Enum.Operation.Call, 0, 0, 0, address(0), address(0), _safeNonce
        );

        // Creating signed content for safe wallet.
        {
            (uint8 v0, bytes32 r0, bytes32 s0) = vm.sign(walletPk, burnTxHash);
            sig = abi.encodePacked(r0, s0, v0);
        }

        // Tx to burn token.
        vm.expectRevert(TokenCallNotAllowed.selector);
        status = safe.execTransaction(
            address(token), 0, burnData, Enum.Operation.Call, 0, 0, 0, address(0), payable(address(0)), sig
        );
        assertTrue(!status);
    }

    function testRestrictedContract() public {
        vm.prank(address(safe));
        guard.setCounterParty(counterParty);

        vm.prank(counterParty);
        guard.setContractRestriction(address(dummy), true);

        assert(guard.isContractRestricted(counterParty, address(dummy)));
    }

    function testRestrictedSelector() public {
        vm.prank(address(safe));
        guard.setCounterParty(counterParty);

        vm.prank(counterParty);
        guard.setSelectorRestriction(ERC20(token).approve.selector, true);

        assert(guard.isSelectorRestricted(counterParty, ERC20(token).approve.selector));
    }

    function testRestrictedContractSelector() public {
        vm.prank(address(safe));
        guard.setCounterParty(counterParty);

        vm.prank(counterParty);
        guard.setContractSelectorRestriction(address(dummy), ERC20(token).approve.selector, true);

        assert(guard.isContractSelectorRestricted(counterParty, address(dummy), ERC20(token).approve.selector));
    }
}
