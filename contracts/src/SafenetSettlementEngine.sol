// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.28;

import {ISettlementEngine} from "./interfaces/ISettlementEngine.sol";
import {IMessageProcessor} from "./interfaces/IMessageProcessor.sol";
import {Settlement} from "./libraries/Settlement.sol";
import {ISafe} from "./interfaces/ISafe.sol";
import {Enum} from "@safe-global/safe-contracts/contracts/common/Enum.sol";

/**
 * @title Safenet Settlement Engine
 * @notice A contract that manages the Safenet settlement process.
 */
contract SafenetSettlementEngine is ISettlementEngine, IMessageProcessor {
    /*´:°•.°+.*•´.*:˚.°*.˚•´.°:°•.°•.*•´.*:˚.°*.˚•´.°:°•.°+.*•´.*:*/
    /*                          STRUCTS                           */
    /*.•°:°.´+˚.*°.˚:*.´•*.+°.•°:´*.´•*.•°.•°:°.´:•˚°.*°.˚:*.´+°.•*/

    /**
     * @notice The state of the settlement.
     * @custom:member finalizedAt The timestamp of the period when the settlement is finalized.
     *                            Finalized means that the settlement can no longer be proven or challenged.
     *                            After this period, the settlement can be executed, or the challenge can be finished.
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
     * @custom:member initPeriod The period after the attestation timestamp when the settlement can be initiated.
     * @custom:member challengePeriod The period after initiation when the challenge can be initiated.
     * @custom:member proofPeriod The period after the challenge when the proof can be verified.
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
     * @notice The address of the attestation handler.
     */
    address public immutable ATTESTATION_HANDLER;

    /**
     * @notice The home chain ID.
     */
    uint256 public immutable HOME_CHAIN_ID;

    /**
     * @notice ISafenetAttestationHandler
     * @dev We are using address instead of IMessageReceiver to avoid casting.
     */
    address public immutable MESSAGE_RECEIVER;

    /**
     * @notice The collateral fee basis point for the settlement engine.
     *         This is the percentage of the fee that is taken from the collateral, and transferred to the
     *         {COLLATERAL_FEE_BENEFICIARY}. Since the protocol is 100% permissionless and anyone can initiate and challenge
     *         settlements, the fee is required to prevent the challenger from taking both sides in the settlement process for
     *         valid settlements (there's no proof flow to be executed for an invalid settlement) at no cost. If they do so, then
     *         the settlement beneficiary will have to bear the proof costs.
     *         Thus, this fee will be redistributed by the {COLLATERAL_FEE_BENEFICIARY} to the proof costs bearer.
     */
    uint256 public immutable COLLATERAL_FEE_BASIS_POINT;

    /**
     * @notice The address of the collateral fee beneficiary.
     * @dev For the MVP, this could be an address controlled by the DAO.
     *      And the amount could be used to fund the fee required for the challenge flow.
     */
    address public immutable COLLATERAL_FEE_BENEFICIARY;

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
     * @param _homeChainId The home chain Id.
     * @param _messageReceiver The address of the message receiver.
     * @param _collateralFeeBasisPoint The collateral fee basis point for the settlement engine.
     * @param _collateralFeeBeneficiary The address of the collateral fee beneficiary.
     * @dev The collateral fee basis point can be set to 0 if no fee is required.
     *      The collateral fee basis point cannot be higher than 100% (i.e. 10000) to avoid a fee higher than the collateral.
     */
    constructor(
        SettlementEngineParams memory _settlementEngineParams,
        address _attestationHandler,
        uint256 _homeChainId,
        address _messageReceiver,
        uint256 _collateralFeeBasisPoint,
        address _collateralFeeBeneficiary
    ) {
        require(_collateralFeeBasisPoint <= 10000, InvalidCollateralFeeBasisPoint());
        require(_collateralFeeBeneficiary != address(0), InvalidCollateralFeeBeneficiary());
        settlementEngineParams = _settlementEngineParams;
        ATTESTATION_HANDLER = _attestationHandler;
        HOME_CHAIN_ID = _homeChainId;
        MESSAGE_RECEIVER = _messageReceiver;
        COLLATERAL_FEE_BASIS_POINT = _collateralFeeBasisPoint;
        COLLATERAL_FEE_BENEFICIARY = _collateralFeeBeneficiary;
    }

    /*´:°•.°+.*•´.*:˚.°*.˚•´.°:°•.°•.*•´.*:˚.°*.˚•´.°:°•.°+.*•´.*:*/
    /*                          MODIFIERS                         */
    /*.•°:°.´+˚.*°.˚:*.´•*.+°.•°:´*.´•*.•°.•°:°.´:•˚°.*°.˚:*.´+°.•*/

    modifier onlyWithCollateral() {
        if (msg.value != settlementEngineParams.collateral) revert InvalidCollateral();
        _;
    }

    modifier onlyTrustedReceiver() {
        require(msg.sender == MESSAGE_RECEIVER, UntrustedReceiver());
        _;
    }

    /*´:°•.°+.*•´.*:˚.°*.˚•´.°:°•.°•.*•´.*:˚.°*.˚•´.°:°•.°+.*•´.*:*/
    /*                          FUNCTIONS                         */
    /*.•°:°.´+˚.*°.˚:*.´•*.+°.•°:´*.´•*.•°.•°:°.´:•˚°.*°.˚:*.´+°.•*/

    /**
     * @inheritdoc ISettlementEngine
     */
    function init(Settlement.V1Header calldata settlement) external payable onlyWithCollateral {
        SettlementEngineParams memory params = settlementEngineParams;
        require(
            block.timestamp > settlement.attestationTimestamp &&
                block.timestamp < settlement.attestationTimestamp + params.initPeriod,
            InvalidAttestationTimestamp()
        );
        bytes32 settlementHash = Settlement.getSettlementHeaderHash(
            Settlement.getDomainSeparator(block.chainid, address(this)),
            settlement
        );

        require(_settlements[settlementHash].finalizedAt == 0, SettlementAlreadyInitialized());
        _settlements[settlementHash] = SettlementState({
            finalizedAt: block.timestamp + params.challengePeriod,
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
        SettlementState memory settlement = _settlements[settlementHash];
        require(settlement.status == Settlement.State.INITIALIZED, InvalidStateForChallenge());
        require(block.timestamp < settlement.finalizedAt, SettlementAlreadyFinalized());

        _settlements[settlementHash] = SettlementState({
            finalizedAt: block.timestamp + settlementEngineParams.proofPeriod,
            initiator: settlement.initiator,
            challenger: msg.sender,
            status: Settlement.State.CHALLENGED
        });

        emit SettlementChallenged(settlementHash, msg.sender);
    }

    /**
     * @inheritdoc ISettlementEngine
     */
    function execute(Settlement.V1 calldata settlement) external {
        // The settlement can be executed in 2 states:
        // 1. It has been initialized and the challenge period has passed
        // 2. It has been proven
        // Also it is only possible to execute if the execution period has not passed

        bytes32 settlementHash = Settlement.getSettlementHash(
            Settlement.getDomainSeparator(block.chainid, address(this)),
            settlement
        );
        SettlementState memory settlementState = _settlements[settlementHash];

        require(
            settlementState.status == Settlement.State.INITIALIZED || settlementState.status == Settlement.State.PROVEN,
            InvalidStateForExecution()
        );

        require(
            block.timestamp >= settlementState.finalizedAt &&
                block.timestamp <= settlementState.finalizedAt + settlementEngineParams.executionPeriod,
            InvalidExecutionPeriod()
        );

        _settlements[settlementHash].status = Settlement.State.EXECUTED;

        // Transfer the amount to the receiver. If the settlement was challenged,
        // the challenger's collateral is returned to the receiver.
        bool wasChallenged = settlementState.challenger != address(0);

        // We do not require a succesfull collateral return to the initiator because
        // the initiator can be a contract that rejects the collateral return
        // and that would DoS the settlement. The only actor/funds at risk are the initiator and their funds.
        _returnCollateral(_settlements[settlementHash].initiator, wasChallenged);

        // Transfer the settlement amount to the receiver
        require(
            _transferTokenFromSafe(
                settlement.debit.safe,
                settlement.debit.token,
                settlement.liquidityProvider,
                settlement.debit.amount
            ),
            SettlementAmountTransferFailed()
        );

        // Transfer the fee to the fee beneficiary
        // As some token implementations do not support zero token transfer or transfer to zero address,
        // we only transfer if the fee amount > 0 and the fee beneficiary is not a zero address
        // If this is unsuccessful, the whole settlement will be reverted
        if (settlement.debit.feeAmount > 0 && settlement.debit.feeBeneficiary != address(0)) {
            require(
                _transferTokenFromSafe(
                    settlement.debit.safe,
                    settlement.debit.token,
                    settlement.debit.feeBeneficiary,
                    settlement.debit.feeAmount
                ),
                FeeCollectionFailed()
            );
        }

        emit SettlementExecuted(settlementHash);
    }

    /**
     * @inheritdoc ISettlementEngine
     */
    function finishChallenge(bytes32 settlementHash) external {
        SettlementState memory settlement = _settlements[settlementHash];
        require(settlement.status == Settlement.State.CHALLENGED, InvalidStateForChallengeFinish());
        require(
            block.timestamp >= settlement.finalizedAt &&
                block.timestamp <= settlement.finalizedAt + settlementEngineParams.executionPeriod,
            InvalidExecutionPeriod()
        );

        _settlements[settlementHash].status = Settlement.State.INVALID;

        bool success = _returnCollateral(settlement.challenger, true);
        require(success, CollateralReturnFailed());
        emit SettlementInvalidated(settlementHash);
    }

    /**
     * @notice Returns the collateral to the challenger or the processor
     * @param recipient The address of the recipient
     * @param wasChallenged Boolean indicating whether the settlement was challenged
     * @return success Boolean indicating whether the transfer to recipient was successful
     */
    function _returnCollateral(address recipient, bool wasChallenged) internal returns (bool success) {
        uint256 value = uint256(settlementEngineParams.collateral);
        // Transfer the collateral back to the recipient
        // If the settlement was challenged, we need to deduct the COLLATERAL_FEE_BASIS_POINT from the challenger's collateral
        // For that, we do `20000 - COLLATERAL_FEE_BASIS_POINT` to provide the `collateral + (collateral - fee)` to the recipient
        // if challenged
        (success, ) = recipient.call{
            value: (value * (wasChallenged ? 20000 - COLLATERAL_FEE_BASIS_POINT : 10000)) / 10000
        }("");
        if (wasChallenged && COLLATERAL_FEE_BASIS_POINT > 0) {
            COLLATERAL_FEE_BENEFICIARY.call{value: (value * COLLATERAL_FEE_BASIS_POINT) / 10000}("");
        }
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
    function _transferTokenFromSafe(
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
     * @notice Marks a settlement as proven
     * @dev Reverts if the state is invalid for proof or the proof period has not passed
     * @param settlementHash The hash of the settlement
     */
    function _proveSettlement(bytes32 settlementHash) internal {
        SettlementState memory settlement = _settlements[settlementHash];
        require(
            settlement.status == Settlement.State.CHALLENGED || settlement.status == Settlement.State.INITIALIZED,
            InvalidStateForProof()
        );
        require(block.timestamp < settlement.finalizedAt, InvalidProofPeriod());

        _settlements[settlementHash].status = Settlement.State.PROVEN;
        _settlements[settlementHash].finalizedAt = block.timestamp;

        emit SettlementProven(settlementHash);
    }

    /**
     * @inheritdoc IMessageProcessor
     */
    function processMessageFromReceiver(
        uint256 chainId,
        address from,
        bytes calldata data
    ) external onlyTrustedReceiver {
        require(chainId == HOME_CHAIN_ID, InvalidSourceChainIdForCrossChainMessage());
        require(from == ATTESTATION_HANDLER, InvalidSender(from));
        require(data.length == 32, InvalidCrossChainMessageDataLength());
        bytes32 settlementHash;
        /* solhint-disable no-inline-assembly */
        // abi.decode(data, (bytes32));
        assembly ("memory-safe") {
            settlementHash := calldataload(data.offset)
        }
        /* solhint-enable no-inline-assembly */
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
