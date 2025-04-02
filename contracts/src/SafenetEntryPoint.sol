// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.28;

import {ISafenetEntryPoint} from "./interfaces/ISafenetEntryPoint.sol";
import {IMessageSender} from "./interfaces/IMessageSender.sol";
import {IRecorder} from "./interfaces/IRecorder.sol";
import {ISafe} from "./interfaces/ISafe.sol";
import {Attestation} from "./libraries/Attestation.sol";
import {SafeERC20, IERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/**
 * @title Safenet EntryPoint
 * @notice An entrypoint contract for executing Safenet actions.
 */
contract SafenetEntryPoint is ISafenetEntryPoint {
    using SafeERC20 for IERC20;

    /**
     * @notice The address of the relayer of the entrypoint.
     */
    address public immutable RELAYER;

    /**
     * @notice The address of the attestation handler on the home chain.
     */
    address public immutable ATTESTATION_HANDLER;

    /**
     * @notice The domain separator for computing attestation hashes.
     * @dev Note that a foreign domain is used for hashing attestations, instead of computing one tied to a particular
     *      entrypoint contract. This is because the verifying contract and chain for attestation is always the home
     *      chain, and not where the attestation is actually produced on Safenet transaction execution.
     */
    bytes32 public immutable ATTESTATION_DOMAIN;

    /**
     * @notice The chain ID of the home chain.
     */
    uint256 public immutable HOME_CHAIN_ID;

    /**
     * @notice The {IMessageSender} used to send recorded attestations to the attestation handler on the home chain.
     */
    address public immutable MESSAGE_SENDER;

    /**
     * @notice The address of the message receiver on the home chain.
     */
    address public immutable HOME_CHAIN_MESSAGE_RECEIVER;

    /**
     * @notice Mapping from an attestation hash and the timestamp when it was recorded.
     */
    mapping(bytes32 attestationHash => uint256 timestamp) internal _attestations;

    /**
     * @param relayer The address of the account that relays Safenet actions.
     * @param attestationHandler The address of the verifying contract in Home Chain (Guarantee Engine).
     * @param homeChainId The chain ID of the home chain.
     * @param messageSender The address of the message sender on the current chain.
     * @param homeChainMessageReceiver The address of the message receiver on the home chain.
     */
    constructor(
        address relayer,
        address attestationHandler,
        uint256 homeChainId,
        address messageSender,
        address homeChainMessageReceiver
    ) {
        require(relayer != address(0), InvalidRelayer());
        require(attestationHandler != address(0), InvalidAttestationHandler());
        require(homeChainId != 0, InvalidHomeChainId());
        require(homeChainMessageReceiver != address(0), InvalidHomeChainMessageReceiver());
        require(messageSender != address(0), InvalidMessageSender());

        RELAYER = relayer;
        ATTESTATION_HANDLER = attestationHandler;
        ATTESTATION_DOMAIN = Attestation.getDomainSeparator(homeChainId, attestationHandler);
        HOME_CHAIN_ID = homeChainId;
        MESSAGE_SENDER = messageSender;
        HOME_CHAIN_MESSAGE_RECEIVER = homeChainMessageReceiver;
    }

    /**
     * @notice Ensure that an attestation for a successfully executed Safenet transaction was recorded.
     * @param attestationHash The hash of the attestation.
     */
    modifier onlyRecordedAttestation(bytes32 attestationHash) {
        require(_attestations[attestationHash] != 0, AttestationNotFound());
        _;
    }

    /**
     * @inheritdoc ISafenetEntryPoint
     */
    function executeSafenetAction(
        SafeTx calldata safeTx,
        Attestation.Spend[] calldata spends,
        Attestation.Debit[] calldata debits,
        Attestation.Record[] memory records,
        address liquidityProvider
    ) external {
        require(msg.sender == RELAYER, UnauthorizedCaller(msg.sender));

        bytes32 safeTxHash = _getSafeTxHash(safeTx);

        _record(records, Attestation.RecordKind.PRE);

        // Liquidity provider transfers all spending funds to the Safe executing the action. Note that the liquidity
        // provider authorization is implicit, as the action execution can only be relayed by the entrypoint owner.
        for (uint256 i = 0; i < spends.length; i++) {
            IERC20(spends[i].token).safeTransferFrom(liquidityProvider, safeTx.safe, spends[i].amount);
        }

        // Execute the Safe transaction for the Safenet action, and revert if it fails. This means that attestations
        // are only ever recorded for successful Safe transactions.
        require(_execSafeTx(safeTx), SafeTransactionReverted(safeTxHash));

        _record(records, Attestation.RecordKind.POST);

        Attestation.V1 memory attestation = Attestation.V1({
            chainId: block.chainid,
            entryPoint: address(this),
            safe: safeTx.safe,
            timestamp: block.timestamp,
            safeTxHash: safeTxHash,
            liquidityProvider: liquidityProvider,
            spends: spends,
            debits: debits,
            records: records
        });
        bytes32 attestationHash = Attestation.getAttestationHash(ATTESTATION_DOMAIN, attestation);
        _attestations[attestationHash] = block.timestamp;

        emit SafenetAttestation(attestationHash, attestation);
    }

    /**
     * @inheritdoc ISafenetEntryPoint
     */
    function sendAttestation(bytes32 attestationHash) external payable onlyRecordedAttestation(attestationHash) {
        bytes memory data = abi.encode(ATTESTATION_HANDLER, abi.encode(attestationHash));

        // Get's the message fee for the message sender. If the message sender is the same as the current chain, the
        // message fee is 0. Otherwise, the message fee is fetched in message sender contract from the message bridge.
        uint256 messageFee = IMessageSender(MESSAGE_SENDER).getMessageFee(
            HOME_CHAIN_ID,
            HOME_CHAIN_MESSAGE_RECEIVER,
            data
        );
        require(msg.value >= messageFee, InsufficientMessageFee(messageFee));

        IMessageSender(MESSAGE_SENDER).sendMessage{value: messageFee}(HOME_CHAIN_ID, HOME_CHAIN_MESSAGE_RECEIVER, data);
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
