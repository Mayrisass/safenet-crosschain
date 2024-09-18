// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Guard} from "../src/Guard.sol";
import {Enum} from "../src/interfaces/IGuard.sol";
import {ISafe} from "../src/interfaces/ISafe.sol";
import {MockSafe} from "./mock/MockSafe.sol";

contract GuardTest is Test {
    Account internal $manager;
    Account internal $processor;
    Guard internal $guard;

    MockSafe internal $safe;

    function setUp() public {
        $manager = makeAccount("manager");
        $processor = makeAccount("processor");
        $safe = new MockSafe();

        $guard = new Guard($manager.addr, 0);
        vm.prank($manager.addr);
        $guard.approveProcessor($processor.addr);
    }

    function test_checkTransaction() public {
        address to = address(0x1);
        uint256 value = 100;
        bytes memory data = "0x";
        Enum.Operation operation = Enum.Operation.Call;
        uint256 safeTxGas = 1000;
        uint256 baseGas = 100;
        uint256 gasPrice = 1;
        address gasToken = address(0x1);
        address payable refundReceiver = payable(address(0x1));
        bytes memory signatures = "0x";
        address msgSender = address(0x1);
        uint256 nonce = 0;

        bytes32 txHash = $safe.getTransactionHash(
            to, value, data, operation, safeTxGas, baseGas, gasPrice, gasToken, refundReceiver, nonce
        );

        (uint8 v, bytes32 r, bytes32 s) = vm.sign($processor.key, txHash);
        bytes memory combinedSignatures = abi.encodePacked(signatures, abi.encodePacked(r, s, v));

        vm.prank(address($safe));
        $guard.checkTransaction(
            to,
            value,
            data,
            operation,
            safeTxGas,
            baseGas,
            gasPrice,
            gasToken,
            refundReceiver,
            combinedSignatures,
            msgSender
        );
    }

    function test_checkTransactionWithDelay() public {
        address to = address(0x1);
        uint256 value = 100;
        bytes memory data = "0x";
        Enum.Operation operation = Enum.Operation.Call;
        uint256 safeTxGas = 1000;
        uint256 baseGas = 100;
        uint256 gasPrice = 1;
        address gasToken = address(0x1);
        address payable refundReceiver = payable(address(0x1));
        bytes memory signatures = "0x";
        address msgSender = address(0x1);
        uint256 nonce = 0;

        bytes32 txHash = $safe.getTransactionHash(
            to, value, data, operation, safeTxGas, baseGas, gasPrice, gasToken, refundReceiver, nonce
        );

        assertTrue($guard.approvedHashes(address($safe), txHash) == 0);

        $guard.approveTxWithDelay(txHash);

        assertTrue($guard.approvedHashes(address(this), txHash) != 0, "Tx not approved");

        (uint8 v, bytes32 r, bytes32 s) = vm.sign($processor.key, txHash);
        bytes memory combinedSignatures = abi.encodePacked(signatures, abi.encodePacked(r, s, v));

        vm.prank(address($safe));
        $guard.checkTransaction(
            to,
            value,
            data,
            operation,
            safeTxGas,
            baseGas,
            gasPrice,
            gasToken,
            refundReceiver,
            combinedSignatures,
            msgSender
        );
    }
}
