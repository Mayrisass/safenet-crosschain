// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.26;

import {_packValidationData} from "@account-abstraction/core/Helpers.sol";
import {IEntryPoint} from "@account-abstraction/interfaces/IEntryPoint.sol";
import {IPaymaster} from "@account-abstraction/interfaces/IPaymaster.sol";
import {PackedUserOperation} from "@account-abstraction/interfaces/PackedUserOperation.sol";
import {IRouterClient} from "@ccip/interfaces/IRouterClient.sol";
import {Client} from "@ccip/libraries/Client.sol";
import {IERC20} from "@forge-std/interfaces/IERC20.sol";
import {Ownable} from "@solady/auth/Ownable.sol";
import {ECDSA} from "@solady/utils/ECDSA.sol";
import {SafeTransferLib} from "@solady/utils/SafeTransferLib.sol";

import {Debit} from "./interfaces/Debit.sol";

contract Paymaster is Ownable, IPaymaster {
    struct UserOpData {
        address token;
        uint256 amount;
        Fund[] funds;
        uint48 deadline;
        uint256 maxCost;
        bytes signature;
    }

    struct Spend {
        address spender;
        uint256 nonce;
        address token;
        uint256 amount;
        Fund[] funds;
        uint48 deadline;
        uint256 maxCost;
        uint128 paymasterVerificationGasLimit;
        uint128 paymasterPostOpGasLimit;
    }

    struct Fund {
        uint64 chainSelector;
        address debitor;
        address depositor;
        address beneficiary;
        address token;
        uint256 amount;
    }

    struct Pending {
        address token;
        uint256 amount;
        Fund[] funds;
    }

    address public immutable ENTRY_POINT;
    address public immutable ROUTER;

    mapping(address spender => bytes32 hash) public pendingHashes;

    event ReleasedFunds(address spender, address token, uint256 amount);

    error UnsupportedEntryPoint();
    error UnsupportedChain(uint256 chainSelector);
    error UnexpectedPostOpMode();
    error PrefundTooHigh(uint256 requiredPrefund);
    error AlreadyPending();
    error NotPending(bytes32 pendingHash);

    constructor(address owner, address entryPoint, address router) {
        if (owner == address(0)) {
            owner = msg.sender;
        }

        _initializeOwner(owner);

        ENTRY_POINT = entryPoint;
        ROUTER = router;
    }

    modifier onlyEntryPoint() {
        require(msg.sender == ENTRY_POINT, UnsupportedEntryPoint());
        _;
    }

    receive() external payable {}

    function validatePaymasterUserOp(PackedUserOperation calldata userOp, bytes32, uint256 requiredPrefund)
        external
        onlyEntryPoint
        returns (bytes memory, uint256)
    {
        Spend memory spend;
        bytes memory signature;
        {
            UserOpData memory data = abi.decode(userOp.paymasterAndData[52:], (UserOpData));
            spend.spender = userOp.sender;
            spend.nonce = userOp.nonce;
            spend.token = data.token;
            spend.amount = data.amount;
            spend.funds = data.funds;
            spend.deadline = data.deadline;
            spend.maxCost = data.maxCost;
            spend.paymasterVerificationGasLimit = uint128(bytes16(userOp.paymasterAndData[20:]));
            spend.paymasterPostOpGasLimit = uint128(bytes16(userOp.paymasterAndData[36:]));
            signature = data.signature;
        }

        require(requiredPrefund <= spend.maxCost, PrefundTooHigh(requiredPrefund));

        bytes32 spendHash = getSpendHash(spend);
        bool signatureFailed = ECDSA.recover(spendHash, signature) != owner();

        Pending memory pending = Pending({token: spend.token, amount: spend.amount, funds: spend.funds});
        bytes32 pendingHash = keccak256(abi.encode(pending));

        require(pendingHashes[spend.spender] == bytes32(0), AlreadyPending());
        pendingHashes[spend.spender] = pendingHash;

        bytes memory context = abi.encode(spend.spender, pending);
        uint256 validationData = _packValidationData(signatureFailed, spend.deadline, 0);

        return (context, validationData);
    }

    function postOp(PostOpMode mode, bytes calldata context, uint256, uint256) external onlyEntryPoint {
        // `postOp` should never revert, and if it does, we want the bundle to revert as we do not
        // want to fund the user operation without successfully sending a CCIP message.
        require(mode != PostOpMode.postOpReverted, UnexpectedPostOpMode());

        (address spender, Pending memory pending) = abi.decode(context, (address, Pending));

        if (pendingHashes[spender] != bytes32(0)) {
            _releaseFunds(spender, pending);
        }
    }

    function releaseFunds(Pending memory pending) external {
        bytes32 pendingHash = keccak256(abi.encode(pending));
        require(pendingHashes[msg.sender] == pendingHash, NotPending(pendingHash));
        _releaseFunds(msg.sender, pending);
    }

    function _releaseFunds(address spender, Pending memory pending) internal {
        delete pendingHashes[spender];

        Debit memory debit =
            Debit({depositor: address(0), beneficiary: address(0), spender: spender, token: address(0), amount: 0});
        Client.EVM2AnyMessage memory message = Client.EVM2AnyMessage({
            receiver: "",
            data: "",
            tokenAmounts: new Client.EVMTokenAmount[](0),
            feeToken: address(0),
            // TODO(nlordell): set a reasonable gas limit.
            extraArgs: Client._argsToBytes(Client.EVMExtraArgsV1({gasLimit: 100000}))
        });

        for (uint256 i = 0; i < pending.funds.length; i++) {
            Fund memory fund = pending.funds[i];

            debit.depositor = fund.depositor;
            debit.beneficiary = fund.beneficiary;
            debit.token = fund.token;
            debit.amount = fund.amount;

            message.receiver = abi.encode(fund.debitor);
            message.data = abi.encode(debit);

            uint256 ccipFee = IRouterClient(ROUTER).getFee(fund.chainSelector, message);
            IRouterClient(ROUTER).ccipSend{value: ccipFee}(fund.chainSelector, message);
        }

        SafeTransferLib.safeTransfer(pending.token, spender, pending.amount);
        emit ReleasedFunds(spender, pending.token, pending.amount);
    }

    function getSpendHash(Spend memory spend) public view returns (bytes32) {
        bytes32 domainSeparator = keccak256(
            abi.encode(
                keccak256("EIP712Domain(uint256 chainId,address verifyingContract)"), block.chainid, address(this)
            )
        );

        Fund[] memory funds = spend.funds;
        bytes32[] memory fundHashes = new bytes32[](funds.length);
        for (uint256 i = 0; i < funds.length; i++) {
            Fund memory fund = funds[i];
            fundHashes[i] = keccak256(
                abi.encode(
                    keccak256(
                        "Fund(uint64 chainSelector,address debitor,address depositor,address beneficiary,address token,uint256 amount)"
                    ),
                    fund.chainSelector,
                    fund.debitor,
                    fund.depositor,
                    fund.beneficiary,
                    fund.token,
                    fund.amount
                )
            );
        }

        bytes32 spendStructHash = keccak256(
            abi.encode(
                keccak256(
                    "Spend(address spender,uint256 nonce,address token,uint256 amount,Fund[] funds,uint48 deadline,uint256 maxCost,uint128 paymasterVerificationGasLimit,uint128 paymasterPostOpGasLimit)Fund(uint64 chainSelector,address debitor,address depositor,address beneficiary,address token,uint256 amount)"
                ),
                spend.spender,
                spend.nonce,
                spend.token,
                spend.amount,
                keccak256(abi.encodePacked(fundHashes)),
                spend.deadline,
                spend.maxCost,
                spend.paymasterVerificationGasLimit,
                spend.paymasterPostOpGasLimit
            )
        );

        return keccak256(abi.encodePacked(hex"1901", domainSeparator, spendStructHash));
    }

    function withdraw(address token, uint256 amount) external onlyOwner returns (uint256) {
        if (token == address(0)) {
            if (amount == 0) {
                amount = address(this).balance;
            }
            SafeTransferLib.safeTransferETH(owner(), amount);
        } else {
            if (amount == 0) {
                amount = IERC20(token).balanceOf(address(this));
            }
            SafeTransferLib.safeTransfer(token, owner(), amount);
        }

        return amount;
    }

    function withdrawDeposit(uint256 amount) external onlyOwner returns (uint256) {
        if (amount == 0) {
            amount = IEntryPoint(ENTRY_POINT).balanceOf(address(this));
        }
        IEntryPoint(ENTRY_POINT).withdrawTo(payable(owner()), amount);
        return amount;
    }

    function addStake(uint32 unstakeDelay) external payable onlyOwner {
        IEntryPoint(ENTRY_POINT).addStake{value: msg.value}(unstakeDelay);
    }

    function unlockStake() external onlyOwner {
        IEntryPoint(ENTRY_POINT).unlockStake();
    }

    function withdrawStake() external onlyOwner {
        IEntryPoint(ENTRY_POINT).withdrawStake(payable(owner()));
    }
}
