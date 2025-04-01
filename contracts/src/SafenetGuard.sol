// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.28;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
// solhint-disable-next-line no-unused-import
import {BaseGuard, Guard} from "@safe-global/safe-contracts/contracts/base/GuardManager.sol";
import {ISafe, Enum} from "./interfaces/ISafe.sol";

/**
 * @title Safenet Guard
 * @notice A Guard for Safenet enabled Safe accounts that requires approval from a guarantor to execute transactions.
 *         This enables many Safenet enabled features by having a guarantor enforce things such as credible commitments
 *         and additional security guarantees.
 */
contract SafenetGuard is BaseGuard, Ownable {
    /**
     * @notice Delay period in seconds required to execute a transaction without approval from the guarantor.
     */
    uint256 public immutable DELAY;

    /**
     * @notice The guarantor that is allowed to approve Safe transactions.
     */
    address public guarantor;

    /**
     * @notice The address of the entrypoint contract that is used to execute Safenet actions.
     */
    address public entryPoint;

    /**
     * @notice Mapping to store maturity timestamps for pre-approved Safe transactions.
     */
    mapping(address safe => mapping(bytes32 safeTxHash => uint256 approvedAfter)) public approvedHashes;

    /**
     * @notice A new guarantor address is set.
     * @param guarantor The new guarantor address.
     */
    event GuarantorSet(address guarantor);

    /**
     * @notice A new entrypoint address is set.
     * @param entryPoint The new entrypoint address.
     */
    event EntryPointSet(address entryPoint);

    /**
     * @notice A Safe transaction hash was pre-approved.
     * @param safe The address of the Safe whose transaction was pre-approved.
     * @param safeTxHash The hash of the pre-approved transaction.
     * @param approvedAfter The timestamp that the pre-approval matures and the Safe transaction can be executed without
     *        approval from the guarantor.
     */
    event ApprovedTxHash(address safe, bytes32 safeTxHash, uint256 approvedAfter);

    /**
     * @notice A Safe transaction was not approved.
     */
    error NotApproved();

    /**
     * @notice Constructor
     * @param _owner The address of the owner that can set guarantors.
     * @param _delay The delay period for executing transactions without a verifier signature.
     */
    constructor(address _owner, uint256 _delay) Ownable(_owner) {
        DELAY = _delay;
    }

    /**
     * @inheritdoc Guard
     * @dev This guard requires transactions to have an additional guarantor approval in order to allow execution.
     *      Guarantor approval can be expressed in one of two ways:
     *      * The transaction origin is the guarantor - as their signature is implicit in the EVM transaction signature
     *      * By ECDSA signature appended to the Safe transaction's {signatures} bytes. The expected format is
     *        `abi.encodePacked(r, s, v)`.
     *      If the guarantor is not configured (in other words, if it is set to `address(0)`), then the guard's
     *      transaction check always succeeds.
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
        address msgSender
    ) external view override {
        // Cache guarantor storage access - we don't want to read it more than once.
        address _guarantor = guarantor;

        // First, check if either the guarantor is disabled (set to `address(0)`) or if they are the transaction origin
        // meaning that we have an implicit approval and do not need to verify an additional signature on-chain.
        // solhint-disable-next-line avoid-tx-origin
        if (_guarantor == address(0) || _guarantor == tx.origin || msgSender == _guarantor || msgSender == entryPoint) {
            return;
        }

        // Always allow calls to pre-approve Safe transactions. This functions as an escape hatch for the Safe account
        // in case the guarantor is not approving transactions. Effectively, this limits the damage to the account in
        // the case of a malicious guarantor to a denial of service for {DELAY} seconds.
        if (_isApproveTxWithDelayCall(to, value, data, operation)) {
            return;
        }

        // Compute the Safe transaction hash.
        uint256 nonce = ISafe(msg.sender).nonce() - 1;
        bytes32 safeTxHash = ISafe(msg.sender).getTransactionHash(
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

        // Check if the transaction is approved by the guarantor by co-signature. The co-signature is expected to be
        // appended to the Safe transaction {signatures} bytes and is exactly 65-bytes long.
        (address signer, ECDSA.RecoverError err, ) = ECDSA.tryRecover(safeTxHash, signatures[signatures.length - 65:]);
        if (signer == _guarantor && err == ECDSA.RecoverError.NoError) {
            return;
        }

        // If the transaction is not approved by the guarantor, check if the transaction has a matured pre-approval.
        uint256 approvedAfter = approvedHashes[msg.sender][safeTxHash];
        // We split the below require statements into two to reduce gas usage.
        require(approvedAfter != 0, NotApproved());
        require(block.timestamp >= approvedAfter, NotApproved());
    }

    /* solhint-disable no-empty-blocks */
    /**
     * @inheritdoc Guard
     */
    function checkAfterExecution(bytes32, bool) external override {}
    /* solhint-enable no-empty-blocks */

    /**
     * @notice Set a new guarantor address. Only one guarantor can be configured at a time; the previously configured
     *         guarantor will no longer be set.
     * @dev Setting the {guarantor} to `address(0)` disables guarantor approval checks. This is a mechanism to allow
     *      the guard to be decommissioned while allowing configured Safes to function without requiring pre-approvals.
     * @param newGuarantor The new guarantor address.
     */
    function setGuarantor(address newGuarantor) external onlyOwner {
        guarantor = newGuarantor;
        emit GuarantorSet(newGuarantor);
    }

    /**
     * @notice Set a new entrypoint address. This is the entrypoint that will be used to execute Safenet actions.
     * @param newEntryPoint The new entrypoint address.
     */
    function setEntryPoint(address newEntryPoint) external onlyOwner {
        entryPoint = newEntryPoint;
        emit EntryPointSet(newEntryPoint);
    }

    /**
     * @notice Approve an arbitrary transaction with a delay. This does not require a signature from the verifier.
     * @param safeTxHash The Safe transaction hash to approve.
     */
    function approveTxWithDelay(bytes32 safeTxHash) external {
        uint256 approvedAfter = block.timestamp + DELAY;
        approvedHashes[msg.sender][safeTxHash] = approvedAfter;
        emit ApprovedTxHash(msg.sender, safeTxHash, approvedAfter);
    }

    /**
     * @dev Checks if a call is to this contract's {approveTxWithDelay} function.
     * @param to The address of the contract being called.
     * @param value The call value.
     * @param data The call data.
     * @param operation The Safe operation used in the call.
     * @return isApproval Whether or not the call is to this contract's {approveTxWithDelay} function.
     */
    function _isApproveTxWithDelayCall(
        address to,
        uint256 value,
        bytes calldata data,
        Enum.Operation operation
    ) internal view returns (bool isApproval) {
        return
            to == address(this) &&
            value == 0 &&
            data.length >= 36 &&
            bytes4(data[0:4]) == this.approveTxWithDelay.selector &&
            operation == Enum.Operation.Call;
    }
}
