// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

import {IMessageSender} from "../../interfaces/IMessageSender.sol";
import {IMessageReceiver} from "../../interfaces/IMessageReceiver.sol";
import {Client} from "@chainlink/contracts-ccip/src/v0.8/ccip/libraries/Client.sol";
import {IRouterClient} from "@chainlink/contracts-ccip/src/v0.8/ccip/interfaces/IRouterClient.sol";

/**
 * @title CCIP Message Sender
 * @notice A contract that can send messages using a CCIP router.
 */
contract CCIPMessageSender is IMessageSender {
    /**
     * @notice The address of the CCIP router.
     */
    address public immutable ROUTER;

    /**
     * @notice Mapping of chain IDs to chain selectors.
     */
    mapping(uint256 chainId => uint64 chainSelector) public CHAIN_SELECTORS;

    /**
     * @notice Error indicating that the array lengths do not match.
     */
    error ChainArrayLengthMismatch();

    /**
     * @param router_ The address of the CCIP router.
     * @param CHAIN_IDS_ The chain IDs for each chain selector.
     * @param CHAIN_SELECTORS_ The chain selectors for each chain ID.
     * @dev The arrays must have the same length for chain ids to chain selector mapping.
     */
    constructor(address router_, uint256[] memory CHAIN_IDS_, uint64[] memory CHAIN_SELECTORS_) {
        require(CHAIN_IDS_.length == CHAIN_SELECTORS_.length, ChainArrayLengthMismatch());

        for (uint256 i = 0; i < CHAIN_IDS_.length; i++) {
            CHAIN_SELECTORS[CHAIN_IDS_[i]] = CHAIN_SELECTORS_[i];
        }

        ROUTER = router_;
    }

    /**
     * @inheritdoc IMessageSender
     */
    function getMessageFee(uint256 chainId, address to, bytes memory data) public view returns (uint256) {
        if (chainId == block.chainid) {
            // current chain id
            return 0;
        } else {
            uint64 destinationChainSelector = CHAIN_SELECTORS[chainId];
            Client.EVM2AnyMessage memory message = Client.EVM2AnyMessage({
                receiver: abi.encode(to),
                data: abi.encode(data, msg.sender),
                tokenAmounts: new Client.EVMTokenAmount[](0),
                extraArgs: bytes(""), // TODO: Need to update this based on gas usage.
                feeToken: address(0) // We leave the feeToken empty indicating we'll pay raw native.
            });

            return IRouterClient(ROUTER).getFee(destinationChainSelector, message);
        }
    }

    /**
     * @inheritdoc IMessageSender
     */
    function sendMessage(uint256 chainId, address to, bytes memory data) external payable {
        bytes memory dataWithMsgSender = abi.encode(data, msg.sender);
        if (chainId == block.chainid) {
            // current chain id
            IMessageReceiver(to).receiveMessage(chainId, msg.sender, dataWithMsgSender);
            emit LocalMessageSent(abi.encode(to));
        } else {
            uint64 destinationChainSelector = CHAIN_SELECTORS[chainId];
            Client.EVM2AnyMessage memory message = Client.EVM2AnyMessage({
                receiver: abi.encode(to),
                data: dataWithMsgSender,
                tokenAmounts: new Client.EVMTokenAmount[](0),
                extraArgs: bytes(""), // TODO: Need to update this based on gas usage.
                feeToken: address(0) // We leave the feeToken empty indicating we'll pay raw native.
            });

            bytes32 messageId = IRouterClient(ROUTER).ccipSend{value: msg.value}(destinationChainSelector, message);

            emit CrossChainMessageSent(abi.encode(messageId));
        }
    }
}
