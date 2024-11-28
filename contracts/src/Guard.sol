// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.26;

import {ECDSA} from "solady/src/utils/ECDSA.sol";
import {ProcessorManager} from "./base/ProcessorManager.sol";
import {IERC165} from "./interfaces/IERC165.sol";
import {ITransactionGuard} from "./interfaces/IGuard.sol";
import {ISafe, Enum} from "./interfaces/ISafe.sol";

/**
 * @title Guard
 * @notice A Guard for Safe accounts that requires signature from a verifier address for Safe transactions.
 *         The verifier address is set during deployment.
 */
contract Guard is ITransactionGuard, ProcessorManager {
    /**
     * @notice Delay period in seconds required to execute a transaction without a verifier signature.
     */
    uint256 public immutable DELAY;

    /**
     * @notice Mapping to store approved transaction hashes per Safe account.
     */
    mapping(address => mapping(bytes32 => uint256)) public approvedHashes;

    /**
     * @notice Event emitted when a transaction hash is approved.
     * @param txHash The hash of the approved transaction.
     */
    event ApprovedTxHash(address safe, bytes32 txHash, uint256 approvedAfter);

    /**
     * @notice Error indicating that the transaction is not approved, or approved in the future.
     */
    error DelayPeriodNotOver(bytes32 txHash, uint256 approvedAfter);

    /**
     * @notice Constructor
     * @param manager The address of the manager that can add and remove processors.
     * @param delay The delay period for executing transactions without a verifier signature.
     */
    constructor(address manager, uint256 delay) ProcessorManager(manager) {
        DELAY = delay;
    }

    /**
     * @notice Checks if the contract supports an interface.
     * @param interfaceId The interface ID to check.
     */
    function supportsInterface(bytes4 interfaceId) public pure override(IERC165) returns (bool) {
        return interfaceId == type(ITransactionGuard).interfaceId || interfaceId == type(IERC165).interfaceId;
    }

    /**
     * @notice Checks if the transaction is valid based on either signatures data or scheduled transaction.
     */
    function checkTransaction(
        address to,
        uint256 value,
        bytes calldata data,
        Enum.Operation operation,
        uint256 safeTxGas,
        uint256 baseGas,
        uint256 gasPrice,
        address gasToken,
        address payable refundReceiver,
        bytes calldata signatures,
        address /* msgSender */
    ) external view override {
        // Skip check for signature or approved hash if call is to Guard with approveTxWithDelay calldata
        if (_isApproveTxWithDelayCall(to, value, data, operation)) {
            return;
        }

        uint256 nonce = ISafe(msg.sender).nonce() - 1;
        bytes32 txHash = ISafe(msg.sender).getTransactionHash(
            to,
            value,
            data,
            operation,
            safeTxGas,
            baseGas,
            gasPrice,
            gasToken,
            refundReceiver,
            nonce
        );

        if (approvedHashes[msg.sender][txHash] == 0) {
            _checkSignature(txHash, signatures[signatures.length - 65:]);
        } else {
            uint256 approvedAfter = approvedHashes[msg.sender][txHash];
            require(block.timestamp >= approvedAfter, DelayPeriodNotOver(txHash, approvedAfter));
        }
    }

    /**
     * @notice A post-execution hook function called by Safe.
     */
    function checkAfterExecution(bytes32, bool) external override {}

    /**
     * @notice Approve an arbitrary transaction with a delay. This does not require a signature from the verifier.
     * @param txHash The Safe transaction hash to approve.
     */
    function approveTxWithDelay(bytes32 txHash) external {
        uint256 approvedAfter = block.timestamp + DELAY;
        approvedHashes[msg.sender][txHash] = approvedAfter;
        emit ApprovedTxHash(msg.sender, txHash, approvedAfter);
    }

    function _isApproveTxWithDelayCall(
        address to,
        uint256 value,
        bytes calldata data,
        Enum.Operation operation
    ) internal view returns (bool) {
        return
            to == address(this) &&
            value == 0 &&
            data.length >= 36 &&
            bytes4(data[0:4]) == this.approveTxWithDelay.selector &&
            operation == Enum.Operation.Call;
    }

    function _checkSignature(bytes32 hash, bytes memory signature) internal view {
        address processor = ECDSA.recover(hash, signature);
        checkProcessor(processor);
    }
}
