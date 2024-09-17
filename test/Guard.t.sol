// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Guard} from "../src/Guard.sol";
import {Enum} from "../src/interfaces/IGuard.sol";
import {Paymaster} from "../src/Paymaster.sol";
import {MockEntryPoint, MockRouter} from "./Paymaster.t.sol";
import {ISafe} from "../src/interfaces/ISafe.sol";
import {MockSafe} from "./mock/MockSafe.sol";

contract GuardTest is Test {
    bytes32 constant DOMAIN_SEPARATOR = keccak256("EIP712Domain(uint256 chainId,address verifyingContract)");

    Account internal $verifier;
    Guard internal $guard;
    Paymaster internal $paymaster;
    Account internal $owner;

    MockEntryPoint internal $entryPoint;
    MockRouter internal $router;
    MockSafe internal $safe;

    function setUp() public {
        $verifier = makeAccount("verifier");
        $owner = makeAccount("owner");
        $entryPoint = new MockEntryPoint();
        $router = new MockRouter();
        $safe = new MockSafe();

        vm.prank($verifier.addr);
        $guard = new Guard($verifier.addr, 0, address($router));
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

        (uint8 v, bytes32 r, bytes32 s) = vm.sign($verifier.key, txHash);
        bytes memory verifierSignatures = abi.encodePacked(signatures, abi.encodePacked(r, s, v));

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
            verifierSignatures,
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

        bytes32 hash = $safe.getTransactionHash(
            to, value, data, operation, safeTxGas, baseGas, gasPrice, gasToken, refundReceiver, nonce
        );

        (uint8 v, bytes32 r, bytes32 s) = vm.sign($verifier.key, hash);

        assertTrue($guard.approvedHashes(address($safe), hash) == 0);

        $guard.approveTxWithDelay(hash);

        assertTrue($guard.approvedHashes(address(this), hash) != 0, "Tx not approved");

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
            abi.encodePacked(signatures, abi.encodePacked(r, s, v)),
            msgSender
        );
    }
}
