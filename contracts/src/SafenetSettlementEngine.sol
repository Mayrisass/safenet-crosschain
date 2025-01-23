// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity ^0.8.20;

import {ISettlementEngine} from "./interfaces/ISettlementEngine.sol";
import {IMessageReceiver} from "./interfaces/IMessageReceiver.sol";
import {Settlement} from "./libraries/Settlement.sol";
import {ISafe} from "./interfaces/ISafe.sol";
import {Enum} from "@safe-global/safe-contracts/contracts/common/Enum.sol";
import {CCIPReceiver} from "@chainlink/contracts-ccip/src/v0.8/ccip/applications/CCIPReceiver.sol";
import {Client} from "@chainlink/contracts-ccip/src/v0.8/ccip/libraries/Client.sol";

/**
 * @title Safenet Settlement Engine
 * @notice A contract that manages the Safenet settlement process.
 */
contract SafenetSettlementEngine is ISettlementEngine, CCIPReceiver {
    /*´:°•.°+.*•´.*:˚.°*.˚•´.°:°•.°•.*•´.*:˚.°*.˚•´.°:°•.°+.*•´.*:*/
    /*                          STRUCTS                           */
    /*.•°:°.´+˚.*°.˚:*.´•*.+°.•°:´*.´•*.•°.•°:°.´:•˚°.*°.˚:*.´+°.•*/

    /**
     * @notice The state of the settlement.
     * @custom:member finalizedAt The timestamp of the period when the settlement is finalized.
     *                            Finalized means that the settlement can no longer be proven or challenged.
     *                            After this period, the settlement can be executed or the challenge can be finished.
     *                            Timestamp is extended if the settlement is challenged by the proof period (engine's parameter).
     *                            By default, the settlement is finalized when the challenge period (engine's parameter) expires.
     * @custom:member initiator The address of the settlement initiator. The initiator is the address that will receive the
     *                          collateral back if the settlement is successful.
     * @custom:member challenger The address of the settlement challenger. The challenger is the address that will receive the
     *                           collateral back if the challenge is successful.
     * @custom:member status The status of the settlement.
     */
    struct SettlementState {
        uint256 finalizedAt;
        address initiator;
        address challenger;
        Settlement.State status;
    }

    /**
     * @notice The parameters for the settlement engine.
     * @dev It is packed into a single storage slot to save gas.
     * @custom:member collateral The collateral required for the challenge or settlement initiation.
     * @custom:member initPeriod The period after attestation timestamp when the challenge can be initiated.
     * @custom:member challengePeriod The period after initiation when the challenge can be initiated.
     * @custom:member proofPeriod The period after challenge when the proof can be verified.
     * @custom:member executionPeriod The period after settlement or a successful challenge can be executed.
     */
    struct SettlementEngineParams {
        uint128 collateral;
        uint32 initPeriod;
        uint32 challengePeriod;
        uint32 proofPeriod;
        uint32 executionPeriod;
    }

    /*´:°•.°+.*•´.*:˚.°*.˚•´.°:°•.°•.*•´.*:˚.°*.˚•´.°:°•.°+.*•´.*:*/
    /*                          STORAGE                           */
    /*.•°:°.´+˚.*°.˚:*.´•*.+°.•°:´*.´•*.•°.•°:°.´:•˚°.*°.˚:*.´+°.•*/

    /**
     * @notice The parameters for the settlement engine.
     */
    SettlementEngineParams public settlementEngineParams;

    /**
     * @notice The address of the settlement receiver. The receiver is the address
     *         which will receive the debited amount and the collateral in case of a successful settlement.
     */
    address public immutable SETTLEMENT_RECEIVER;

    /**
     * @notice The address of the attestation handler.
     */
    address public immutable ATTESTATION_HANDLER;

    /**
     * @notice The home chain selector for CCIP.
     */
    uint64 public immutable HOME_CHAIN_SELECTOR;

    /**
     * @notice Mapping of settlements to their state.
     */
    mapping(bytes32 settlementHash => SettlementState state) private _settlements;

    /*´:°•.°+.*•´.*:˚.°*.˚•´.°:°•.°•.*•´.*:˚.°*.˚•´.°:°•.°+.*•´.*:*/
    /*                          CONSTRUCTOR                       */
    /*.•°:°.´+˚.*°.˚:*.´•*.+°.•°:´*.´•*.•°.•°:°.´:•˚°.*°.˚:*.´+°.•*/

    /**
     * @notice Constructor for the Safenet Settlement Engine.
     * @param _settlementEngineParams The parameters for the settlement engine.
     * @param _attestationHandler The address of the attestation handler.
     * @param _router The address of the router.
     * @param _homeChainSelector The home chain selector for CCIP.
     */
    constructor(
        SettlementEngineParams memory _settlementEngineParams,
        address _attestationHandler,
        address _router,
        uint64 _homeChainSelector
    ) CCIPReceiver(_router) {
        settlementEngineParams = _settlementEngineParams;
        ATTESTATION_HANDLER = _attestationHandler;
        HOME_CHAIN_SELECTOR = _homeChainSelector;
    }

    /*´:°•.°+.*•´.*:˚.°*.˚•´.°:°•.°•.*•´.*:˚.°*.˚•´.°:°•.°+.*•´.*:*/
    /*                          MODIFIERS                         */
    /*.•°:°.´+˚.*°.˚:*.´•*.+°.•°:´*.´•*.•°.•°:°.´:•˚°.*°.˚:*.´+°.•*/

    modifier onlyWithCollateral() {
        if (msg.value != settlementEngineParams.collateral) revert InvalidCollateral();
        _;
    }

    /*´:°•.°+.*•´.*:˚.°*.˚•´.°:°•.°•.*•´.*:˚.°*.˚•´.°:°•.°+.*•´.*:*/
    /*                          FUNCTIONS                         */
    /*.•°:°.´+˚.*°.˚:*.´•*.+°.•°:´*.´•*.•°.•°:°.´:•˚°.*°.˚:*.´+°.•*/

    /**
     * @inheritdoc ISettlementEngine
     */
    function init(Settlement.V1Header memory settlement) external payable onlyWithCollateral {
        require(
            block.timestamp > settlement.attestationTimestamp &&
                block.timestamp < settlement.attestationTimestamp + settlementEngineParams.initPeriod,
            InvalidAttestationTimestamp()
        );
        bytes32 settlementHash = Settlement.getSettlementHeaderHash(
            Settlement.getDomainSeparator(block.chainid, address(this)),
            settlement
        );

        require(_settlements[settlementHash].finalizedAt == 0, SettlementAlreadyInitialized());
        _settlements[settlementHash] = SettlementState({
            finalizedAt: block.timestamp + settlementEngineParams.challengePeriod,
            initiator: msg.sender,
            status: Settlement.State.INITIALIZED,
            challenger: address(0)
        });

        emit SettlementInitiated(settlementHash);
    }

    /**
     * @inheritdoc ISettlementEngine
     */
    function challenge(bytes32 settlementHash) external payable onlyWithCollateral {
        require(_settlements[settlementHash].status == Settlement.State.INITIALIZED, InvalidStateForChallenge());
        require(block.timestamp < _settlements[settlementHash].finalizedAt, SettlementAlreadyFinalized());

        _settlements[settlementHash] = SettlementState({
            finalizedAt: block.timestamp + settlementEngineParams.proofPeriod,
            initiator: _settlements[settlementHash].initiator,
            challenger: msg.sender,
            status: Settlement.State.CHALLENGED
        });

        emit SettlementChallenged(settlementHash);
    }

    /**
     * @inheritdoc ISettlementEngine
     */
    function execute(Settlement.V1 memory settlement) external {
        // The settlement can be executed in 2 states:
        // 1. It has been initialized and the challenge period has passed
        // 2. It has been proven
        // Also it is only possible to execute if the execution period has not passed

        bytes32 settlementHash = Settlement.getSettlementHash(
            Settlement.getDomainSeparator(block.chainid, address(this)),
            settlement
        );

        Settlement.State settlementStatus = _settlements[settlementHash].status;
        require(
            settlementStatus == Settlement.State.INITIALIZED || settlementStatus == Settlement.State.PROVEN,
            InvalidStateForExecution()
        );

        uint256 settlementFinalizedAt = _settlements[settlementHash].finalizedAt;
        require(
            block.timestamp >= settlementFinalizedAt &&
                block.timestamp <= settlementFinalizedAt + settlementEngineParams.executionPeriod,
            InvalidExecutionPeriod()
        );

        _settlements[settlementHash].status = Settlement.State.EXECUTED;

        // Transfer the amount to the receiver. If the settlement was challenged,
        // the challenger's collateral is returned to the receiver.
        bool wasChallenged = _settlements[settlementHash].challenger != address(0);
        returnCollateral(_settlements[settlementHash].initiator, wasChallenged);

        // Transfer the settlement amount to the receiver
        require(
            transferTokenFromSafe(
                settlement.debit.safe,
                settlement.debit.token,
                settlement.liquidityProvider,
                settlement.debit.amount
            ),
            SettlementAmountTransferFailed()
        );

        // Transfer the fee to the fee beneficiary
        require(
            transferTokenFromSafe(
                settlement.debit.safe,
                settlement.debit.token,
                settlement.debit.feeBeneficiary,
                settlement.debit.feeAmount
            ),
            FeeCollectionFailed()
        );

        emit SettlementExecuted(settlementHash);
    }

    /**
     * @inheritdoc ISettlementEngine
     */
    function finishChallenge(bytes32 settlementHash) external {
        require(_settlements[settlementHash].status == Settlement.State.CHALLENGED, InvalidStateForChallengeFinish());
        require(
            block.timestamp >= _settlements[settlementHash].finalizedAt &&
                block.timestamp <= _settlements[settlementHash].finalizedAt + settlementEngineParams.executionPeriod,
            InvalidExecutionPeriod()
        );

        _settlements[settlementHash].status = Settlement.State.INVALID;

        returnCollateral(_settlements[settlementHash].challenger, true);
        emit SettlementInvalidated(settlementHash);
    }

    /**
     * @notice Returns the collateral to the challenger or the processor
     * @dev Reverts if the collateral return fails
     * @param recipient The address of the recipient
     * @param wasChallenged Whether the collateral was challenged. If true,
     *                      we return the challenger's collateral to the recipient
     */
    function returnCollateral(address recipient, bool wasChallenged) internal {
        // If the settlement was challenged, the recipient gets both collaterals: processor's and challenger's
        // Shifting by 1 bit is equivalent to multiplying by 2 and shifting by 0 is equivalent to multiplying by 1
        uint256 value = uint256(settlementEngineParams.collateral) << (wasChallenged ? 1 : 0);
        (bool success, ) = recipient.call{value: value}("");
        require(success, CollateralReturnFailed());
    }

    /**
     * @notice Transfers tokens from a Safe to a specified recipient
     * @dev Handles both ERC20 tokens (when token address is non-zero) and native ETH (when token address is zero)
     *      Supports reverting ERC20 tokens and the ones that return a boolean value
     *      It doesn't check that the token contract address contains code
     * @param safe The address of the Safe contract to execute the transfer from
     * @param token The address of the ERC20 token to transfer (address(0) for ETH)
     * @param to The recipient address
     * @param amount The amount of tokens/ETH to transfer
     * @return success Boolean indicating whether the transfer was successful
     */
    function transferTokenFromSafe(
        address safe,
        address token,
        address to,
        uint256 amount
    ) internal returns (bool success) {
        if (token != address(0)) {
            bytes memory callData = abi.encodeWithSignature("transfer(address,uint256)", to, amount);
            bytes memory returnData;
            (success, returnData) = ISafe(safe).execTransactionFromModuleReturnData(
                token,
                0,
                callData,
                Enum.Operation.Call
            );
            if (!success || (returnData.length != 0 && returnData.length != 32)) return false;

            // The return data is optional for the transfer function, but if it is there, it MUST be true
            if (returnData.length > 0) {
                success = abi.decode(returnData, (bool));
            }
        } else {
            success = ISafe(safe).execTransactionFromModule(to, amount, "", Enum.Operation.Call);
        }
    }

    /**
     * @notice Marks a settlement. Used on the home chain when the attestation handler can directly verify the settlement.
     * @dev Reverts if the sender is not the attestation handler
     * @param settlementHash The hash of the settlement
     */
    function proveHomeChainSettlement(bytes32 settlementHash) external {
        // TODO: Shall we also check the chain id?
        require(msg.sender == ATTESTATION_HANDLER, InvalidSender());

        _proveSettlement(settlementHash);
    }

    /**
     * @notice Marks a settlement as proven
     * @dev Reverts if the state is invalid for proof or the proof period has not passed
     * @param settlementHash The hash of the settlement
     */
    function _proveSettlement(bytes32 settlementHash) internal {
        require(
            _settlements[settlementHash].status == Settlement.State.CHALLENGED ||
                _settlements[settlementHash].status == Settlement.State.INITIALIZED,
            InvalidStateForProof()
        );
        require(block.timestamp < _settlements[settlementHash].finalizedAt, InvalidProofPeriod());

        _settlements[settlementHash].status = Settlement.State.PROVEN;
        _settlements[settlementHash].finalizedAt = block.timestamp;

        emit SettlementProven(settlementHash);
    }

    /**
     * @inheritdoc CCIPReceiver
     */
    function _ccipReceive(Client.Any2EVMMessage memory message) internal override {
        // CCIP supports non-evm chains, so we need ensure the source chain selector is the home chain selector
        // before decoding the sender
        require(message.sourceChainSelector == HOME_CHAIN_SELECTOR, InvalidSourceChainSelectorForCrossChainMessage());
        // Verify the sender is the Attestation Handler contract
        require(abi.decode(message.sender, (address)) == ATTESTATION_HANDLER, InvalidSender());
        require(message.data.length == 32, InvalidCrossChainMessageDataLength());

        bytes32 settlementHash = abi.decode(message.data, (bytes32));
        _proveSettlement(settlementHash);
    }

    /**
     * @notice Returns the state of a settlement
     * @param settlementHash The hash of the settlement
     * @return The state of the settlement
     */
    function getSettlementState(bytes32 settlementHash) public view returns (SettlementState memory) {
        return _settlements[settlementHash];
    }
}
