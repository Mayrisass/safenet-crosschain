// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

import {ISafenetEntryPoint} from "./interfaces/ISafenetEntryPoint.sol";
import {IMessenger} from "./interfaces/IMessenger.sol";
import {IRecorder} from "./interfaces/IRecorder.sol";
import {ISafe} from "./interfaces/ISafe.sol";
import {Attestation} from "./libraries/Attestation.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/interfaces/IERC20.sol";

/**
 * @title EntryPoint
 * @notice An Entrypoint contract to interact with the Safe Contract in the Safenet ecosystem.
 *         The EntryPoint contract also stores the required guarantees for validation.
 */
contract SafenetEntryPoint is ISafenetEntryPoint, Ownable {
    /**
     * @notice The address of the attestation handler on the home chain.
     */
    address public immutable ATTESTATION_HANDLER;

    /**
     * @notice The domain separator for computing attestation hashes.
     * @dev Note that a foreign domain is used for hashing attestations, instead of computing one tied to a particular
     *      entry point contract. This is because the verifying contract and chain for attestation is always the home
     *      chain, and not where the attestation is actually produced on Safenet transaction execution.
     */
    bytes32 public immutable ATTESTATION_DOMAIN;

    /**
     * @notice The {IMessenger} implementation for sending attestations to the attestation handler on the home chain.
     */
    address public immutable MESSENGER;

    /**
     * @notice Mapping from an attestation hash and the timestamp when it was recorded.
     */
    mapping(bytes32 attestationHash => uint256 timestamp) attestations;

    /**
     * @notice Error indicating that the attestation handler address on the home chain is zero.
     */
    error InvalidAttestationHandler();

    /**
     * @notice Error indicating that the messenger specified at construction is zero.
     */
    error InvalidMessenger();

    /**
     * @param relayer The address of the account that relays Safenet actions.
     * @param messenger The address of the home chain messager to use.
     * @param attestationHandler The address of the verifying contract in Home Chain (Guarantee Engine).
     */
    constructor(address relayer, address attestationHandler, uint256 homeChainId, address messenger) Ownable(relayer) {
        require(attestationHandler != address(0), InvalidAttestationHandler());
        require(messenger != address(0), InvalidMessenger());

        ATTESTATION_HANDLER = attestationHandler;
        ATTESTATION_DOMAIN = Attestation.getDomainSeparator(homeChainId, attestationHandler);
        MESSENGER = messenger;
    }

    /**
     * @notice Ensure that an attestation for a successfully executed Safenet transaction was recorded.
     * @param attestationHash The hash of the attestation.
     */
    modifier onlyRecordedAttestation(bytes32 attestationHash) {
        require(attestations[attestationHash] != 0, AttestationNotFound());
        _;
    }

    /**
     * @inheritdoc ISafenetEntryPoint
     */
    function executeSafenetAction(
        SafeTx memory safeTx,
        Attestation.Spend[] memory spends,
        Attestation.Debit[] memory debits,
        Attestation.Record[] memory records,
        address liquidityProvider
    ) external onlyOwner {
        bytes32 safeTxHash = _getSafeTxHash(safeTx);

        _record(records, Attestation.RecordKind.PRE);

        // Liquidity provider transfers all spending funds to the Safe executing the action. Note that the liquidity
        // provider authorization is implicit, as the action execution can only be relayed by the entry point owner.
        for (uint256 i = 0; i < spends.length; i++) {
            IERC20(spends[i].token).transferFrom(liquidityProvider, safeTx.safe, spends[i].amount);
        }

        // Execute the Safe transaction for the Safenet action, and revert if it fails. This means that attestations
        // are only ever recorded for successful Safe transactions.
        require(_execSafeTx(safeTx), SafeTransactionReverted(safeTxHash));

        _record(records, Attestation.RecordKind.POST);

        Attestation.V1 memory attestation = Attestation.V1({
            entryPoint: address(this),
            timestamp: block.timestamp,
            safeTxHash: safeTxHash,
            spends: spends,
            debits: debits,
            records: records
        });
        bytes32 attestationHash = Attestation.getAttestationHash(ATTESTATION_DOMAIN, attestation);
        attestations[attestationHash] = block.timestamp;

        emit SafenetAttestation(attestationHash, attestation);
    }

    /**
     * @inheritdoc ISafenetEntryPoint
     */
    function sendAttestation(bytes32 attestationHash) external onlyOwner onlyRecordedAttestation(attestationHash) {
        IMessenger(MESSENGER).sendMessage(ATTESTATION_HANDLER, abi.encode(attestationHash));
    }

    /**
     * @notice Returns the hash of the provided Safe transaction.
     * @param safeTx The Safe transaction to hash.
     * @return safeTxHash The hash of the specified Safe transaction.
     */
    function _getSafeTxHash(SafeTx memory safeTx) internal view returns (bytes32 safeTxHash) {
        return
            ISafe(safeTx.safe).getTransactionHash(
                safeTx.to,
                safeTx.value,
                safeTx.data,
                safeTx.operation,
                safeTx.safeTxGas,
                safeTx.baseGas,
                safeTx.gasPrice,
                safeTx.gasToken,
                safeTx.refundReceiver,
                ISafe(safeTx.safe).nonce()
            );
    }

    /**
     * @notice Tries to executes the Safe transaction.
     * @param safeTx The Safe transaction to execute.
     * @return success Whether or not te Safe transaction succeeded.
     */
    function _execSafeTx(SafeTx memory safeTx) internal returns (bool success) {
        try
            ISafe(safeTx.safe).execTransaction(
                safeTx.to,
                safeTx.value,
                safeTx.data,
                safeTx.operation,
                safeTx.safeTxGas,
                safeTx.baseGas,
                safeTx.gasPrice,
                safeTx.gasToken,
                safeTx.refundReceiver,
                safeTx.signatures
            )
        returns (bool ok) {
            return ok;
        } catch {
            return false;
        }
    }

    /**
     * @notice Execute the provided records of the specified kind.
     * @dev Note that this contract reuses the {records} memory instead of allocating again.
     * @param records The records to execute.
     * @param recordKind Filter which records to execute.
     */
    function _record(Attestation.Record[] memory records, Attestation.RecordKind recordKind) internal {
        for (uint256 i = 0; i < records.length; i++) {
            if (records[i].kind == recordKind) {
                records[i].data = IRecorder(records[i].recorder).record(records[i].data);
            }
        }
    }
}
