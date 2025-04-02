// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.28;

import {IMessageReceiver} from "../../interfaces/IMessageReceiver.sol";
import {CCIPReceiver} from "@chainlink/contracts-ccip/src/v0.8/ccip/applications/CCIPReceiver.sol";
import {Client} from "@chainlink/contracts-ccip/src/v0.8/ccip/libraries/Client.sol";
import {IMessageProcessor} from "../../interfaces/IMessageProcessor.sol";

/**
 * @title CCIP Message Receiver
 * @notice A contract that can receive messages from a CCIP router.
 */
contract CCIPMessageReceiver is IMessageReceiver, CCIPReceiver {
    /* solhint-disable var-name-mixedcase */
    /**
     * @notice Mapping of chain selectors to message senders.
     * @dev Can only be set in the constructor.
     */
    mapping(uint64 chainSelector => address messageSender) public MESSAGE_SENDERS;

    /**
     * @notice Mapping of chain IDs to chain selectors.
     * @dev Can only be set in the constructor.
     */
    mapping(uint256 chainId => uint64 chainSelector) public CHAIN_SELECTORS;

    /**
     * @notice Mapping of chain selectors to chain IDs.
     * @dev Can only be set in the constructor.
     */
    mapping(uint64 chainSelector => uint256 chainId) public CHAIN_IDS;
    /* solhint-enable var-name-mixedcase */

    /**
     * @notice Error indicating that the array lengths do not match.
     */
    error ArrayLengthMismatch();

    /**
     * @param ccipRouter The address of the CCIP router.
     * @param messageSenders The message senders for each chain selector.
     * @param chainIds The chain IDs for each chain selector.
     * @param chainSelectors The chain selectors for each chain ID.
     * @dev The arrays must have the same length, because if an entrypoint is present in a chain,
     *      we should also add it's id and ccip selector for processing.
     */
    constructor(
        address ccipRouter,
        address[] memory messageSenders,
        uint256[] memory chainIds,
        uint64[] memory chainSelectors
    ) CCIPReceiver(ccipRouter) {
        require(
            messageSenders.length == chainSelectors.length && chainIds.length == chainSelectors.length,
            ArrayLengthMismatch()
        );

        for (uint256 i = 0; i < messageSenders.length; i++) {
            MESSAGE_SENDERS[chainSelectors[i]] = messageSenders[i];
            CHAIN_IDS[chainSelectors[i]] = chainIds[i];
            CHAIN_SELECTORS[chainIds[i]] = chainSelectors[i];
        }
    }

    /**
     * @notice Modifier that only allows the trusted sender to call the function.
     * @param chainId The chain ID where the trusted sender is available.
     */
    modifier onlyTrustedSender(uint256 chainId) {
        require(isTrustedSender(chainId), InvalidSender());
        _;
    }

    /**
     * @inheritdoc IMessageReceiver
     */
    function isTrustedSender(uint256 chainId) public view returns (bool) {
        return msg.sender == MESSAGE_SENDERS[CHAIN_SELECTORS[chainId]];
    }

    /**
     * @inheritdoc IMessageReceiver
     * @dev The `from` address is not used in this implementation, as msg.sender is checked using modifier.
     */
    function receiveMessage(
        uint256 chainId,
        address /* from */,
        bytes calldata data
    ) external onlyTrustedSender(chainId) {
        bytes memory msgSender;
        /* solhint-disable no-inline-assembly */
        assembly ("memory-safe") {
            mstore(msgSender, 0x20) // length
            mstore(add(msgSender, 0x20), caller()) // msg.sender
        }
        /* solhint-enable no-inline-assembly */
        _processReceivedMessage(
            Client.Any2EVMMessage({
                messageId: bytes32(0),
                sourceChainSelector: CHAIN_SELECTORS[chainId],
                sender: msgSender,
                data: data,
                destTokenAmounts: new Client.EVMTokenAmount[](0)
            })
        );
    }

    /**
     * @inheritdoc CCIPReceiver
     */
    function _ccipReceive(Client.Any2EVMMessage memory message) internal override {
        address messageSender;
        /* solhint-disable no-inline-assembly */
        assembly ("memory-safe") {
            // assembly for abi.decode(message.sender, (address))
            // mload(add(message, 0x40)) = offset of message.sender
            // add(mload(add(message, 0x40)), 0x20) = offset of message.sender data part (skipping length)
            messageSender := mload(add(mload(add(message, 0x40)), 0x20))
        }
        /* solhint-enable no-inline-assembly */
        require(messageSender == MESSAGE_SENDERS[message.sourceChainSelector], InvalidSender());
        _processReceivedMessage(message);
    }

    /**
     * @notice Processes the received message.
     * @param message The received message.
     * @dev Decodes the incoming message and calls the processMessageFromReceiver function of the `to` address.
     */
    function _processReceivedMessage(Client.Any2EVMMessage memory message) internal {
        (bytes memory toAndData, address from) = abi.decode(message.data, (bytes, address));
        (address to, bytes memory data) = abi.decode(toAndData, (address, bytes));
        // Here we are not checking the `to` address, as we trust the sender to provide the correct address.
        IMessageProcessor(to).processMessageFromReceiver(CHAIN_IDS[message.sourceChainSelector], from, data);
    }
}
