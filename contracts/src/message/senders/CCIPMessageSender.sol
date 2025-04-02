// SPDX-License-Identifier: LGPL-3.0-only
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

    /* solhint-disable var-name-mixedcase */
    /**
     * @notice Mapping of chain IDs to chain selectors.
     * @dev Can only be set in the constructor.
     */
    mapping(uint256 chainId => uint64 chainSelector) public CHAIN_SELECTORS;
    /* solhint-enable var-name-mixedcase */

    /**
     * @notice Error indicating that the array lengths do not match.
     */
    error ChainArrayLengthMismatch();

    /**
     * @param ccipRouter The address of the CCIP router.
     * @param chainIds The chain IDs for each chain selector.
     * @param chainSelectors The chain selectors for each chain ID.
     * @dev The arrays must have the same length for chain ids to chain selector mapping.
     */
    constructor(address ccipRouter, uint256[] memory chainIds, uint64[] memory chainSelectors) {
        require(chainIds.length == chainSelectors.length, ChainArrayLengthMismatch());

        for (uint256 i = 0; i < chainIds.length; i++) {
            CHAIN_SELECTORS[chainIds[i]] = chainSelectors[i];
        }

        ROUTER = ccipRouter;
    }

    /**
     * @inheritdoc IMessageSender
     */
    function getMessageFee(uint256 chainId, address to, bytes calldata data) public view returns (uint256) {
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
        bytes memory _to;
        /* solhint-disable no-inline-assembly */
        assembly ("memory-safe") {
            // assembly for abi.encode(to)
            mstore(_to, 0x20) // length of to
            mstore(add(_to, 0x20), to) // to address
        }
        /* solhint-enable no-inline-assembly */
        if (chainId == block.chainid) {
            // current chain id
            IMessageReceiver(to).receiveMessage(chainId, msg.sender, dataWithMsgSender);
            emit LocalMessageSent(_to);
        } else {
            uint64 destinationChainSelector = CHAIN_SELECTORS[chainId];
            Client.EVM2AnyMessage memory message = Client.EVM2AnyMessage({
                receiver: _to,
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
