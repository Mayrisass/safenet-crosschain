// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

import {IMessageReceiver} from "../../interfaces/IMessageReceiver.sol";
import {CCIPReceiver} from "@chainlink/contracts-ccip/src/v0.8/ccip/applications/CCIPReceiver.sol";
import {Client} from "@chainlink/contracts-ccip/src/v0.8/ccip/libraries/Client.sol";
import {IRouterClient} from "@chainlink/contracts-ccip/src/v0.8/ccip/interfaces/IRouterClient.sol";
import {ISafenetAttestationHandler} from "../../interfaces/ISafenetAttestationHandler.sol";
import {IMessageProcessor} from "../../interfaces/IMessageProcessor.sol";

/**
 * @title CCIP Message Receiver
 * @notice A contract that can receive messages from a CCIP router.
 */
contract CCIPMessageReceiver is IMessageReceiver, CCIPReceiver {
    /**
     * @notice Mapping of chain selectors to message senders.
     */
    mapping(uint64 chainSelector => address messageSender) public MESSAGE_SENDERS;

    /**
     * @notice Mapping of chain IDs to chain selectors.
     */
    mapping(uint256 chainId => uint64 chainSelector) public CHAIN_SELECTORS;

    /**
     * @notice Mapping of chain selectors to chain IDs.
     */
    mapping(uint64 chainSelector => uint256 chainId) public CHAIN_IDS;

    /**
     * @notice Error indicating that the array lengths do not match.
     */
    error ArrayLengthMismatch();

    /**
     * @param router_ The address of the CCIP router.
     * @param MESSAGE_SENDERS_ The message senders for each chain selector.
     * @param CHAIN_IDS_ The chain IDs for each chain selector.
     * @param CHAIN_SELECTORS_ The chain selectors for each chain ID.
     * @dev The arrays must have the same length, because if an entrypoint is present in a chain,
     *      we should also add it's id and ccip selector for processing.
     */
    constructor(
        address router_,
        address[] memory MESSAGE_SENDERS_,
        uint256[] memory CHAIN_IDS_,
        uint64[] memory CHAIN_SELECTORS_
    ) CCIPReceiver(router_) {
        require(
            MESSAGE_SENDERS_.length == CHAIN_SELECTORS_.length && CHAIN_IDS_.length == CHAIN_SELECTORS_.length,
            ArrayLengthMismatch()
        );

        for (uint256 i = 0; i < MESSAGE_SENDERS_.length; i++) {
            MESSAGE_SENDERS[CHAIN_SELECTORS_[i]] = MESSAGE_SENDERS_[i];
            CHAIN_IDS[CHAIN_SELECTORS_[i]] = CHAIN_IDS_[i];
            CHAIN_SELECTORS[CHAIN_IDS_[i]] = CHAIN_SELECTORS_[i];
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
        bytes memory data
    ) external onlyTrustedSender(chainId) {
        processReceivedMessage(
            Client.Any2EVMMessage({
                messageId: bytes32(0),
                sourceChainSelector: CHAIN_SELECTORS[chainId],
                sender: abi.encode(msg.sender),
                data: data,
                destTokenAmounts: new Client.EVMTokenAmount[](0)
            })
        );
    }

    /**
     * @inheritdoc CCIPReceiver
     */
    function _ccipReceive(Client.Any2EVMMessage memory message) internal override {
        processReceivedMessage(message);
    }

    /**
     * @notice Processes the received message.
     * @param message The received message.
     * @dev Decodes the incoming message and calls the processMessageFromReceiver function of the `to` address.
     */
    function processReceivedMessage(Client.Any2EVMMessage memory message) internal {
        address messageSender = abi.decode(message.sender, (address));

        require(messageSender == MESSAGE_SENDERS[message.sourceChainSelector], InvalidSender());

        (bytes memory toAndData, address from) = abi.decode(message.data, (bytes, address));
        (address to, bytes memory data) = abi.decode(toAndData, (address, bytes));
        // Here we are not checking the `to` address, as we trust the sender to provide the correct address.
        IMessageProcessor(to).processMessageFromReceiver(CHAIN_IDS[message.sourceChainSelector], from, data);
    }
}
