// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.26;

import {_packValidationData} from "@account-abstraction/core/Helpers.sol";
import {IPaymaster} from "@account-abstraction/interfaces/IPaymaster.sol";
import {PackedUserOperation} from "@account-abstraction/interfaces/PackedUserOperation.sol";
import {Client} from "@ccip/libraries/Client.sol";
import {Test, console} from "@forge-std/Test.sol";
import {ERC20} from "@solady/tokens/ERC20.sol";

import {Paymaster} from "../src/Paymaster.sol";
import {Debit} from "../src/interfaces/Debit.sol";

contract PaymasterTest is Test {
    Account internal $owner;

    MockEntryPoint internal $entryPoint;
    MockRouter internal $router;
    MockAccount internal $account;
    MockToken internal $token;

    address internal $debitor;
    address internal $beneficiary;
    Paymaster internal $paymaster;

    function setUp() external {
        $owner = makeAccount("owner");

        $entryPoint = new MockEntryPoint();
        $router = new MockRouter();
        $account = new MockAccount();
        $token = new MockToken();

        $debitor = 0xDDdDddDdDdddDDddDDddDDDDdDdDDdDDdDDDDDDd;
        $beneficiary = 0xbBbBBBBbbBBBbbbBbbBbbbbBBbBbbbbBbBbbBBbB;

        vm.prank($owner.addr);
        $paymaster = new Paymaster($owner.addr, address($entryPoint), address($router));

        vm.deal(address($paymaster), 1 ether);
        $token.mint(address($paymaster), 1000000 ether);
    }

    function test_GetSpendHash() public view {
        Paymaster.Spend memory spend = Paymaster.Spend({
            spender: address(0xadd1),
            nonce: 0x5afe,
            token: address(0xadd2),
            amount: 420 ether,
            funds: new Paymaster.Fund[](2),
            deadline: 0xffffffff,
            maxCost: 13.37 ether,
            paymasterVerificationGasLimit: 1000000,
            paymasterPostOpGasLimit: 200000
        });
        spend.funds[0] = Paymaster.Fund({
            chainSelector: 777,
            debitor: address(0x7770dddd),
            depositor: address(0xadde),
            beneficiary: address(0x7770bbbb),
            token: address(0x7770add2),
            amount: 42 ether
        });
        spend.funds[1] = Paymaster.Fund({
            chainSelector: 11155111,
            debitor: address(0x111551110dddd),
            depositor: address(0xaddf),
            beneficiary: address(0x111551110bbbb),
            token: address(0x111551110add2),
            amount: 1337 ether
        });

        bytes32 expectedHash = keccak256(
            abi.encodePacked(
                hex"1901",
                keccak256(
                    abi.encode(
                        0x47e79534a245952e8b16893a336b85a3d9ea9fa8c573f3d803afb92a79469218,
                        block.chainid,
                        address($paymaster)
                    )
                ),
                // Computed with Ethers.js
                //
                // ```js
                // ethers.TypedDataEncoder.hashStruct(
                //     "Spend",
                //     {
                //         Spend: [
                //             { type: "address", name: "spender" },
                //             { type: "uint256", name: "nonce" },
                //             { type: "address", name: "token" },
                //             { type: "uint256", name: "amount" },
                //             { type: "Fund[]", name: "funds" },
                //             { type: "uint48", name: "deadline" },
                //             { type: "uint256", name: "maxCost" },
                //             { type: "uint128", name: "paymasterVerificationGasLimit" },
                //             { type: "uint128", name: "paymasterPostOpGasLimit" },
                //         ],
                //         Fund: [
                //             { type: "uint64", name: "chainSelector" },
                //             { type: "address", name: "debitor" },
                //             { type: "address", name: "depositor" },
                //             { type: "address", name: "beneficiary" },
                //             { type: "address", name: "token" },
                //             { type: "uint256", name: "amount" },
                //         ],
                //     },
                //     {
                //         spender: "0x000000000000000000000000000000000000add1",
                //         nonce: 0x5afe,
                //         token: "0x000000000000000000000000000000000000add2",
                //         amount: ethers.parseEther("420"),
                //         funds: [
                //             {
                //                 chainSelector: 777,
                //                 debitor: "0x000000000000000000000000000000007770dddd",
                //                 depositor: "0x000000000000000000000000000000000000adde",
                //                 beneficiary: "0x000000000000000000000000000000007770bbbb",
                //                 token: "0x000000000000000000000000000000007770add2",
                //                 amount: ethers.parseEther("42"),
                //             },
                //             {
                //                 chainSelector: 11155111,
                //                 debitor: "0x000000000000000000000000000111551110dddd",
                //                 depositor: "0x000000000000000000000000000000000000addf",
                //                 beneficiary: "0x000000000000000000000000000111551110bbbb",
                //                 token: "0x000000000000000000000000000111551110add2",
                //                 amount: ethers.parseEther("1337"),
                //             },
                //         ],
                //         deadline: 0xffffffff,
                //         maxCost: ethers.parseEther("13.37"),
                //         paymasterVerificationGasLimit: 1000000,
                //         paymasterPostOpGasLimit: 200000
                //     },
                // );
                // ```
                bytes32(0xf81658d7084adfe798ee982376f14a5f244709518671c397f39001414698801c)
            )
        );

        assertEq($paymaster.getSpendHash(spend), expectedHash);
    }

    function test_ValidatePaymasterUserOp() public {
        Paymaster.Spend memory spend = Paymaster.Spend({
            spender: address($account),
            nonce: 0x5afe,
            token: address($token),
            amount: 1 ether,
            funds: new Paymaster.Fund[](1),
            deadline: type(uint48).max,
            maxCost: type(uint256).max,
            paymasterVerificationGasLimit: 100000,
            paymasterPostOpGasLimit: 2000000
        });
        spend.funds[0] = Paymaster.Fund({
            chainSelector: 11155111,
            debitor: $debitor,
            beneficiary: $beneficiary,
            depositor: address(0xadde),
            token: address($token),
            amount: 1.01 ether
        });

        bytes32 spendHash = $paymaster.getSpendHash(spend);
        bytes memory signature;
        {
            (uint8 v, bytes32 r, bytes32 s) = vm.sign($owner.key, spendHash);
            signature = abi.encodePacked(r, s, v);
        }

        Paymaster.UserOpData memory data = Paymaster.UserOpData({
            token: spend.token,
            amount: spend.amount,
            funds: spend.funds,
            deadline: spend.deadline,
            maxCost: spend.maxCost,
            signature: signature
        });

        Paymaster.Pending memory pending =
            Paymaster.Pending({token: spend.token, amount: spend.amount, funds: spend.funds});
        bytes32 pendingHash = keccak256(abi.encode(pending));

        PackedUserOperation memory userOp;
        userOp.sender = spend.spender;
        userOp.nonce = spend.nonce;
        userOp.paymasterAndData = abi.encodePacked(
            address($paymaster), spend.paymasterVerificationGasLimit, spend.paymasterPostOpGasLimit, abi.encode(data)
        );
        bytes32 userOpHash = bytes32(0); // unused.

        vm.prank(address($entryPoint));
        (bytes memory context, uint256 validationData) =
            $paymaster.validatePaymasterUserOp(userOp, userOpHash, spend.maxCost);

        assertEq(keccak256(context), keccak256(abi.encode(spend.spender, pending)));
        assertEq(validationData, _packValidationData(false, spend.deadline, 0));
        assertEq($paymaster.pendingHashes(spend.spender), pendingHash);
    }

    function test_ReleaseFunds() public {
        Paymaster.Pending memory pending =
            Paymaster.Pending({token: address($token), amount: 1 ether, funds: new Paymaster.Fund[](2)});
        pending.funds[0] = Paymaster.Fund({
            chainSelector: 777,
            debitor: $debitor,
            beneficiary: $beneficiary,
            depositor: address(0xadde),
            token: address($token),
            amount: 0.1 ether
        });
        pending.funds[1] = Paymaster.Fund({
            chainSelector: 11155111,
            debitor: $debitor,
            beneficiary: $beneficiary,
            depositor: address(0xaddf),
            token: address($token),
            amount: 0.91 ether
        });
        bytes32 pendingHash = keccak256(abi.encode(pending));

        vm.store(address($paymaster), keccak256(abi.encode(address($account), 0)), pendingHash);

        vm.expectEmit(address($router));
        emit MockRouter.CCIPMessage(
            pending.funds[0].chainSelector,
            pending.funds[0].debitor,
            abi.encode(
                Debit({
                    depositor: pending.funds[0].depositor,
                    beneficiary: pending.funds[0].beneficiary,
                    spender: address($account),
                    token: pending.token,
                    amount: pending.funds[0].amount
                })
            )
        );
        vm.expectEmit(address($router));
        emit MockRouter.CCIPMessage(
            pending.funds[1].chainSelector,
            pending.funds[1].debitor,
            abi.encode(
                Debit({
                    depositor: pending.funds[1].depositor,
                    beneficiary: pending.funds[1].beneficiary,
                    spender: address($account),
                    token: pending.token,
                    amount: pending.funds[1].amount
                })
            )
        );
        vm.expectEmit(address($paymaster));
        emit Paymaster.ReleasedFunds(address($account), address($token), 1 ether);

        vm.prank(address($account));
        $paymaster.releaseFunds(pending);

        assertEq($paymaster.pendingHashes(address($account)), bytes32(0));
        assertEq($token.balanceOf(address($account)), 1 ether);
    }

    function test_UserOperation() public {
        Paymaster.Spend memory spend = Paymaster.Spend({
            spender: address($account),
            nonce: 0x5afe,
            token: address($token),
            amount: 1 ether,
            funds: new Paymaster.Fund[](1),
            deadline: 0,
            maxCost: 0.1 ether,
            paymasterVerificationGasLimit: 100000,
            paymasterPostOpGasLimit: 2000000
        });
        spend.funds[0] = Paymaster.Fund({
            chainSelector: 11155111,
            debitor: $debitor,
            beneficiary: $beneficiary,
            depositor: address(0xadde),
            token: address($token),
            amount: 1.01 ether
        });

        bytes32 spendHash = $paymaster.getSpendHash(spend);
        bytes memory signature;
        {
            (uint8 v, bytes32 r, bytes32 s) = vm.sign($owner.key, spendHash);
            signature = abi.encodePacked(r, s, v);
        }

        Paymaster.UserOpData memory data = Paymaster.UserOpData({
            token: spend.token,
            amount: spend.amount,
            funds: spend.funds,
            deadline: spend.deadline,
            maxCost: spend.maxCost,
            signature: signature
        });

        Paymaster.Pending memory pending =
            Paymaster.Pending({token: spend.token, amount: spend.amount, funds: spend.funds});

        address target = address(0x7a49e7);
        MockAccount.Call[] memory calls = new MockAccount.Call[](2);
        calls[0] = MockAccount.Call({
            to: payable(address($paymaster)),
            value: 0,
            data: abi.encodeCall($paymaster.releaseFunds, (pending))
        });
        calls[1] = MockAccount.Call({
            to: payable(address($token)),
            value: 0,
            data: abi.encodeCall($token.transfer, (target, spend.amount))
        });

        PackedUserOperation[] memory ops = new PackedUserOperation[](1);
        ops[0] = PackedUserOperation({
            sender: spend.spender,
            nonce: spend.nonce,
            callData: abi.encodeCall($account.execute, (calls)),
            paymasterAndData: abi.encodePacked(
                address($paymaster), spend.paymasterVerificationGasLimit, spend.paymasterPostOpGasLimit, abi.encode(data)
            ),
            // NOTE: Unused by the mock entry point and test.
            initCode: "",
            accountGasLimits: 0,
            preVerificationGas: 0,
            gasFees: 0,
            signature: ""
        });

        $entryPoint.handleOps(ops, payable(0));

        assertEq($paymaster.pendingHashes(spend.spender), bytes32(0));
        assertEq($token.balanceOf(target), spend.amount);
    }

    function test_UserOperationReleaseFundsInPostOp() public {
        Paymaster.Spend memory spend = Paymaster.Spend({
            spender: address($account),
            nonce: 0x5afe,
            token: address($token),
            amount: 1 ether,
            funds: new Paymaster.Fund[](1),
            deadline: 0,
            maxCost: 0.1 ether,
            paymasterVerificationGasLimit: 100000,
            paymasterPostOpGasLimit: 2000000
        });
        spend.funds[0] = Paymaster.Fund({
            chainSelector: 11155111,
            debitor: $debitor,
            beneficiary: $beneficiary,
            depositor: address(0xadde),
            token: address($token),
            amount: 1.01 ether
        });

        bytes32 spendHash = $paymaster.getSpendHash(spend);
        bytes memory signature;
        {
            (uint8 v, bytes32 r, bytes32 s) = vm.sign($owner.key, spendHash);
            signature = abi.encodePacked(r, s, v);
        }

        Paymaster.UserOpData memory data = Paymaster.UserOpData({
            token: spend.token,
            amount: spend.amount,
            funds: spend.funds,
            deadline: spend.deadline,
            maxCost: spend.maxCost,
            signature: signature
        });

        PackedUserOperation[] memory ops = new PackedUserOperation[](1);
        ops[0] = PackedUserOperation({
            sender: spend.spender,
            nonce: spend.nonce,
            callData: "",
            paymasterAndData: abi.encodePacked(
                address($paymaster), spend.paymasterVerificationGasLimit, spend.paymasterPostOpGasLimit, abi.encode(data)
            ),
            // NOTE: Unused by the mock entry point and test.
            initCode: "",
            accountGasLimits: 0,
            preVerificationGas: 0,
            gasFees: 0,
            signature: ""
        });

        $entryPoint.handleOps(ops, payable(0));

        assertEq($paymaster.pendingHashes(spend.spender), bytes32(0));
        assertEq($token.balanceOf(address($account)), spend.amount);
    }
}

contract MockRouter {
    event CCIPMessage(uint64 chainSelector, address receiver, bytes data);

    function getFee(uint64, Client.EVM2AnyMessage calldata) external pure returns (uint256) {
        return 1;
    }

    function ccipSend(uint64 chainSelector, Client.EVM2AnyMessage calldata message)
        external
        payable
        returns (bytes32)
    {
        address receiver = abi.decode(message.receiver, (address));
        emit CCIPMessage(chainSelector, receiver, message.data);
        return keccak256(abi.encode(chainSelector, message));
    }
}

contract MockToken is ERC20 {
    function name() public pure override returns (string memory) {
        return "Mock Token";
    }

    function symbol() public pure override returns (string memory) {
        return "MOCK";
    }

    function mint(address to, uint256 amount) external returns (bool) {
        _mint(to, amount);
        return true;
    }
}

contract MockEntryPoint {
    uint256 public constant MAX_COST = 0.001 ether;

    function handleOps(PackedUserOperation[] calldata ops, address payable) external {
        // NOTE: Skip user op validation and gas metering for testing...
        for (uint256 i; i < ops.length; i++) {
            address paymaster = address(bytes20(ops[i].paymasterAndData));
            bytes32 userOpHash = bytes32(0); // unused
            (bytes memory context, uint256 validationData) =
                IPaymaster(paymaster).validatePaymasterUserOp(ops[i], userOpHash, MAX_COST);
            require(validationData & 1 == 0);

            (bool success,) = ops[i].sender.call(ops[i].callData);
            IPaymaster.PostOpMode mode = success ? IPaymaster.PostOpMode.opSucceeded : IPaymaster.PostOpMode.opReverted;

            IPaymaster(paymaster).postOp(mode, context, MAX_COST, MAX_COST);
        }
    }
}

contract MockAccount {
    struct Call {
        address payable to;
        uint256 value;
        bytes data;
    }

    fallback() external payable {}
    receive() external payable {}

    function execute(Call[] memory calls) external {
        for (uint256 i = 0; i < calls.length; i++) {
            Call memory call = calls[i];
            (bool success, bytes memory returnData) = call.to.call{value: call.value}(call.data);
            if (!success) {
                assembly ("memory-safe") {
                    revert(add(returnData, 0x20), mload(returnData))
                }
            }
        }
    }
}
